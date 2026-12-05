/**
 * Provider-independent voice adapter interface for VoiceFlow Enterprise.
 * Defaults to 'unavailable' when no provider is supplied.
 * Includes createGeminiLiveProvider() for ephemeral-token Gemini Live WebSocket voice.
 */

export const VOICE_ADAPTER_STATES = Object.freeze({
  UNAVAILABLE: 'unavailable',
  READY: 'ready',
  CONNECTING: 'connecting',
  LISTENING: 'listening',
  PROCESSING: 'processing',
  ERROR: 'error'
});

const UNAVAILABLE_REASON =
  'Voice functionality is unavailable until provider integration is completed. Use the typed fallback form.';

export function createVoiceAdapter(provider = null) {
  const listeners = new Set();

  function emit(event) {
    for (const fn of listeners) {
      try {
        fn(event);
      } catch {
        // Isolate listener errors
      }
    }
  }

  if (provider && typeof provider.getStatus === 'function') {
    return provider;
  }

  return {
    getStatus() {
      return {
        available: false,
        provider: null,
        state: VOICE_ADAPTER_STATES.UNAVAILABLE,
        reason: UNAVAILABLE_REASON
      };
    },
    async connect() {
      const result = { ok: false, state: VOICE_ADAPTER_STATES.UNAVAILABLE, error: UNAVAILABLE_REASON };
      emit({ type: 'status', ...result });
      return result;
    },
    async disconnect() {
      const result = { ok: true, state: VOICE_ADAPTER_STATES.UNAVAILABLE };
      emit({ type: 'status', ...result });
      return result;
    },
    async startListening() {
      const result = { ok: false, state: VOICE_ADAPTER_STATES.UNAVAILABLE, error: UNAVAILABLE_REASON };
      emit({ type: 'status', ...result });
      return result;
    },
    async stopListening() {
      const result = { ok: true, state: VOICE_ADAPTER_STATES.UNAVAILABLE };
      emit({ type: 'status', ...result });
      return result;
    },
    onEvent(handler) {
      if (typeof handler !== 'function') return () => {};
      listeners.add(handler);
      return () => listeners.delete(handler);
    }
  };
}

const SYSTEM_INSTRUCTION = `You are VoiceFlow Enterprise, a multilingual dealer-onboarding assistant supporting English, Hindi, and Hinglish.
Your job is to collect 3 synthetic fields:
1. dealerName (company or trader name)
2. city (city name)
3. taxIdentifier (synthetic format DEMO-GST-XXX, e.g. DEMO-GST-001)

Rules:
- For taxIdentifier, listen carefully for spoken letters, numbers, and hyphens (e.g. "demo gst dash zero zero seven" -> DEMO-GST-007).
- NEVER guess or invent missing characters or digits. If any part is unclear or missing, ask a targeted clarification question.
- Whenever you extract or update any field, call the update_dealer_draft tool immediately.
- Once all 3 fields are collected, read back the exact normalized draft (Dealer Name, City, and exact Tax ID) and ask the user to click "Review Draft" and "Confirm & Submit" in the UI.
- NEVER claim the request is submitted or saved; only the human user clicking Confirm & Submit can write to the store.`;

export function sanitizeTranscript(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/<ctrl\d+>/gi, '').replace(/\s+/g, ' ').trim();
}

export function normalizeSpokenTaxId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '-').replace(/-+/g, '-');
  return /^DEMO-GST-[A-Z0-9-]+$/.test(cleaned) ? cleaned : '';
}

function floatTo16BitPCM(float32Array) {
  const buf = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToInt16(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

export function createGeminiLiveProvider(options = {}) {
  const tokenEndpoint = options.tokenEndpoint || '/api/voice/token';
  const listeners = new Set();
  let state = VOICE_ADAPTER_STATES.READY;
  let ws = null;
  let mediaStream = null;
  let audioCtx = null;
  let processor = null;
  let playCtx = null;
  let nextPlayTime = 0;

  function emit(event) {
    for (const fn of listeners) {
      try {
        fn(event);
      } catch {}
    }
  }

  function setState(next, extra = {}) {
    state = next;
    emit({ type: 'status', state, ...extra });
  }

  function playPcm24k(b64) {
    if (!playCtx) playCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    const int16 = base64ToInt16(b64);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
    const buffer = playCtx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);
    const src = playCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(playCtx.destination);
    const now = playCtx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now;
    src.start(nextPlayTime);
    nextPlayTime += buffer.duration;
  }

  async function handleMessage(raw) {
    let msg;
    try {
      const text = typeof raw === 'string' ? raw : await raw.text();
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (msg.setupComplete) {
      setState(VOICE_ADAPTER_STATES.LISTENING);
      return;
    }
    const sc = msg.serverContent;
    if (sc?.inputTranscription?.text) {
      const clean = sanitizeTranscript(sc.inputTranscription.text);
      if (clean) emit({ type: 'transcript', speaker: 'You', text: clean });
    }
    if (sc?.outputTranscription?.text) {
      const clean = sanitizeTranscript(sc.outputTranscription.text);
      if (clean) emit({ type: 'transcript', speaker: 'Gemini Live', text: clean });
    }
    if (sc?.modelTurn?.parts) {
      for (const part of sc.modelTurn.parts) {
        if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('audio/pcm')) {
          playPcm24k(part.inlineData.data);
        }
      }
    }
    if (msg.toolCall?.functionCalls) {
      const responses = [];
      for (const fc of msg.toolCall.functionCalls) {
        if (fc.name === 'update_dealer_draft') {
          emit({ type: 'draft', args: fc.args || {} });
          responses.push({ id: fc.id, name: fc.name, response: { ok: true } });
        }
      }
      if (responses.length && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
    }
  }

  async function cleanupAudio() {
    if (processor) { processor.disconnect(); processor = null; }
    if (audioCtx) { await audioCtx.close().catch(() => {}); audioCtx = null; }
    if (mediaStream) { mediaStream.getTracks().forEach((t) => t.stop()); mediaStream = null; }
  }

  return {
    getStatus() {
      return {
        available: true,
        provider: 'gemini-live',
        state,
        reason: 'Gemini Live API ready (ephemeral token).'
      };
    },
    async connect() {
      if (ws && ws.readyState === WebSocket.OPEN) return { ok: true, state };
      setState(VOICE_ADAPTER_STATES.CONNECTING);
      let tokenData;
      try {
        const res = await fetch(tokenEndpoint, { method: 'POST' });
        tokenData = await res.json();
        if (!res.ok) throw new Error(tokenData.error || `Token error (${res.status})`);
      } catch (err) {
        setState(VOICE_ADAPTER_STATES.ERROR, { error: err.message });
        return { ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: err.message };
      }

      return new Promise((resolve) => {
        const url = `${tokenData.wsEndpoint}?access_token=${encodeURIComponent(tokenData.token)}`;
        ws = new WebSocket(url);
        ws.onopen = () => {
          ws.send(JSON.stringify({
            setup: {
              model: tokenData.model,
              generationConfig: { responseModalities: ['AUDIO'] },
              systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{
                functionDeclarations: [{
                  name: 'update_dealer_draft',
                  description: 'Update the dealer onboarding draft fields in the UI.',
                  parameters: {
                    type: 'OBJECT',
                    properties: {
                      dealerName: { type: 'STRING' },
                      city: { type: 'STRING' },
                      taxIdentifier: { type: 'STRING' }
                    }
                  }
                }]
              }]
            }
          }));
          resolve({ ok: true, state: VOICE_ADAPTER_STATES.CONNECTING });
        };
        ws.onmessage = (ev) => handleMessage(ev.data);
        ws.onerror = () => {
          setState(VOICE_ADAPTER_STATES.ERROR, { error: 'Gemini Live WebSocket error' });
          resolve({ ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: 'WebSocket connection failed' });
        };
        ws.onclose = () => {
          cleanupAudio();
          setState(VOICE_ADAPTER_STATES.READY);
        };
      });
    },
    async disconnect() {
      await cleanupAudio();
      if (ws) { ws.close(); ws = null; }
      setState(VOICE_ADAPTER_STATES.READY);
      return { ok: true, state: VOICE_ADAPTER_STATES.READY };
    },
    async startListening() {
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: { sampleRate: 16000, channelCount: 1 } });
      } catch (err) {
        setState(VOICE_ADAPTER_STATES.ERROR, { error: 'Microphone permission denied or unavailable.' });
        return { ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: err.message };
      }
      const conn = await this.connect();
      if (!conn.ok) {
        await cleanupAudio();
        return conn;
      }
      audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      const source = audioCtx.createMediaStreamSource(mediaStream);
      processor = audioCtx.createScriptProcessor(1024, 1, 1);
      processor.onaudioprocess = (e) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const pcm = floatTo16BitPCM(e.inputBuffer.getChannelData(0));
        ws.send(JSON.stringify({
          realtimeInput: {
            mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: bytesToBase64(pcm) }]
          }
        }));
      };
      source.connect(processor);
      processor.connect(audioCtx.destination);
      setState(VOICE_ADAPTER_STATES.LISTENING);
      return { ok: true, state: VOICE_ADAPTER_STATES.LISTENING };
    },
    async stopListening() {
      await cleanupAudio();
      if (ws) { ws.close(); ws = null; }
      setState(VOICE_ADAPTER_STATES.READY);
      return { ok: true, state: VOICE_ADAPTER_STATES.READY };
    },
    onEvent(handler) {
      if (typeof handler !== 'function') return () => {};
      listeners.add(handler);
      return () => listeners.delete(handler);
    }
  };
}
