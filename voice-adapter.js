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

const SYSTEM_INSTRUCTION = `You are VoiceFlow Enterprise, a concise multilingual dealer-onboarding assistant supporting English, Hindi, and Hinglish.
Collect 3 synthetic fields:
1. dealerName (company or trader name)
2. city (city name)
3. taxIdentifier (synthetic format DEMO-GST-XXX, e.g. DEMO-GST-001)

Rules:
- Language adaptation: automatically reply in the user's current language—English for English, natural spoken Hindi for Hindi, and natural Hinglish for Hinglish. Adapt immediately if the user switches languages mid-conversation, and respect any explicit request to change language.
- Keep every reply concise (1-2 short sentences), natural, and professional.
- Preserve exact dealerName, city, and taxIdentifier (DEMO-GST-XXX) verbatim—NEVER translate or alter identifiers.
- Clarification questions, verbal corrections, and exact draft readback must all follow the user's current conversational language.
- For taxIdentifier, listen carefully for spoken letters, numbers, and hyphens (e.g. "demo gst dash zero zero seven" -> DEMO-GST-007).
- NEVER guess or invent missing characters or digits. If unclear, ask a targeted question.
- Whenever you extract or update any field, call update_dealer_draft immediately and inspect currentDraft and missingFields in the tool response.
- NEVER ask again for a field that is already present and valid in currentDraft unless the user asks to change it or the tool returns ok:false.
- Support verbal corrections in English, Hindi, and Hinglish at any time. Update only the corrected field(s), read back the exact normalized currentDraft, and ask the user to click "Review Draft" and "Confirm & Submit".
- NEVER claim the request is submitted or saved; only the human user clicking Confirm & Submit can write to the store.`;

export function sanitizeTranscript(text) {
  if (typeof text !== 'string') return '';
  const cleaned = text.replace(/<ctrl\d+>/gi, '').replace(/ {2,}/g, ' ');
  return cleaned.trim() ? cleaned : '';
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
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}

export function decodePcm16ToFloat32(b64) {
  const int16 = base64ToInt16(b64);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] < 0 ? int16[i] / 0x8000 : int16[i] / 0x7fff;
  }
  return float32;
}

export function parsePcmSampleRate(mimeType, fallback = 24000) {
  if (typeof mimeType !== 'string') return fallback;
  const m = mimeType.match(/rate=(\d+)/i);
  const rate = m ? Number(m[1]) : NaN;
  return Number.isFinite(rate) && rate >= 8000 && rate <= 96000 ? rate : fallback;
}

export function downsampleTo16k(float32, inputRate) {
  if (!inputRate || inputRate === 16000) return float32;
  const ratio = inputRate / 16000;
  const outLen = Math.floor(float32.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(float32.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += float32[j];
    out[i] = end > start ? sum / (end - start) : float32[start] || 0;
  }
  return out;
}

export function buildToolResponse(fc, { getDraftSnapshot, onDraft, canceledToolIds } = {}) {
  if (canceledToolIds && canceledToolIds.has(fc.id)) {
    return null;
  }
  const args = fc.args || {};
  const cleanArgs = {};
  if (typeof args.dealerName === 'string' && args.dealerName.trim()) {
    cleanArgs.dealerName = args.dealerName.trim();
  }
  if (typeof args.city === 'string' && args.city.trim()) {
    cleanArgs.city = args.city.trim();
  }
  let taxError = '';
  if (typeof args.taxIdentifier === 'string' && args.taxIdentifier.trim()) {
    const norm = normalizeSpokenTaxId(args.taxIdentifier);
    if (norm) cleanArgs.taxIdentifier = norm;
    else taxError = 'Invalid synthetic taxIdentifier format. Ask user for DEMO-GST-XXX without guessing.';
  }

  if (Object.keys(cleanArgs).length && typeof onDraft === 'function') {
    onDraft(cleanArgs);
  }

  const snap = typeof getDraftSnapshot === 'function' ? getDraftSnapshot() : cleanArgs;
  const currentDraft = {
    dealerName: snap.dealerName || '',
    city: snap.city || '',
    taxIdentifier: snap.taxIdentifier || ''
  };
  const missingFields = ['dealerName', 'city', 'taxIdentifier'].filter((k) => !currentDraft[k]);

  if (taxError) {
    return { id: fc.id, name: fc.name, response: { ok: false, error: taxError, currentDraft, missingFields } };
  }
  return { id: fc.id, name: fc.name, response: { ok: true, currentDraft, missingFields } };
}

export function createGeminiLiveProvider(options = {}) {
  const tokenEndpoint = options.tokenEndpoint || '/api/voice/token';
  const getDraftSnapshot = typeof options.getDraftSnapshot === 'function' ? options.getDraftSnapshot : null;
  const listeners = new Set();
  let state = VOICE_ADAPTER_STATES.READY;
  let ws = null;
  let mediaStream = null;
  let audioCtx = null;
  let processor = null;
  let silentGain = null;
  let playCtx = null;
  let nextPlayTime = 0;
  let activeSources = [];
  let sessionGen = 0;
  let responseEpoch = 0;
  let canceledToolIds = new Set();
  let msgQueue = Promise.resolve();
  let connectStartedAt = 0;
  let lastTurnMarkAt = 0;
  let firstAudioRecorded = false;
  let pcmBuffer16k = [];
  const TOKEN_TIMEOUT_MS = 8000;
  const CONNECT_TIMEOUT_MS = 10000;
  const diagnostics = {
    inputSampleRate: 0,
    outputSampleRate: 24000,
    chunksPlayed: 0,
    underruns: 0,
    interruptions: 0,
    turnsCompleted: 0,
    setupLatencyMs: 0,
    firstAudioLatencyMs: 0,
    lastQueueDelayMs: 0,
    lastToolExecMs: 0
  };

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

  function stopPlayback() {
    for (const src of activeSources) {
      try { src.stop(); } catch {}
    }
    activeSources = [];
    if (playCtx) nextPlayTime = playCtx.currentTime;
  }

  function playPcm(b64, mimeType) {
    const sampleRate = parsePcmSampleRate(mimeType, 24000);
    diagnostics.outputSampleRate = sampleRate;
    if (!playCtx) playCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate });
    if (playCtx.state === 'suspended') playCtx.resume().catch(() => {});
    const float32 = decodePcm16ToFloat32(b64);
    if (!float32.length) return;
    const buffer = playCtx.createBuffer(1, float32.length, sampleRate);
    buffer.getChannelData(0).set(float32);
    const src = playCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(playCtx.destination);
    activeSources.push(src);
    src.onended = () => { activeSources = activeSources.filter((s) => s !== src); };
    const now = playCtx.currentTime;
    if (nextPlayTime < now) {
      if (diagnostics.chunksPlayed > 0) diagnostics.underruns += 1;
      nextPlayTime = now + 0.04;
    }
    src.start(nextPlayTime);
    nextPlayTime += buffer.duration;
    diagnostics.chunksPlayed += 1;
  }

  async function handleMessage(raw, gen, enqueuedAt) {
    if (gen !== sessionGen) return;
    if (enqueuedAt && typeof performance !== 'undefined') {
      diagnostics.lastQueueDelayMs = Math.round(performance.now() - enqueuedAt);
    }
    let msg;
    try {
      const text = typeof raw === 'string' ? raw : await raw.text();
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (gen !== sessionGen) return;
    if (msg.setupComplete) {
      diagnostics.setupLatencyMs = connectStartedAt ? Math.round(performance.now() - connectStartedAt) : 0;
      emit({ type: 'diagnostic', event: 'setupComplete', setupLatencyMs: diagnostics.setupLatencyMs });
      setState(VOICE_ADAPTER_STATES.LISTENING);
      return;
    }

    if (msg.toolCallCancellation?.ids) {
      for (const id of msg.toolCallCancellation.ids) canceledToolIds.add(id);
    }

    if (msg.toolCall?.functionCalls) {
      const tTool = typeof performance !== 'undefined' ? performance.now() : 0;
      const responses = [];
      for (const fc of msg.toolCall.functionCalls) {
        if (fc.name === 'update_dealer_draft') {
          const resp = buildToolResponse(fc, {
            getDraftSnapshot,
            canceledToolIds,
            onDraft: (cleanArgs) => emit({ type: 'draft', args: cleanArgs, epoch: responseEpoch })
          });
          if (resp) responses.push(resp);
        }
      }
      if (responses.length && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
      if (tTool) diagnostics.lastToolExecMs = Math.round(performance.now() - tTool);
    }

    const sc = msg.serverContent;
    if (sc?.interrupted) {
      responseEpoch += 1;
      firstAudioRecorded = false;
      stopPlayback();
      diagnostics.interruptions += 1;
      emit({ type: 'diagnostic', event: 'interrupted', interruptions: diagnostics.interruptions });
    }
    if (sc?.inputTranscription?.text) {
      const clean = sanitizeTranscript(sc.inputTranscription.text);
      if (clean) {
        lastTurnMarkAt = typeof performance !== 'undefined' ? performance.now() : 0;
        firstAudioRecorded = false;
        emit({ type: 'transcript', speaker: 'You', text: clean });
      }
    }
    if (sc?.outputTranscription?.text) {
      const clean = sanitizeTranscript(sc.outputTranscription.text);
      if (clean) emit({ type: 'transcript', speaker: 'Gemini Live', text: clean });
    }
    const turnEpoch = responseEpoch;
    if (sc?.modelTurn?.parts && !sc?.interrupted) {
      for (const part of sc.modelTurn.parts) {
        if (turnEpoch !== responseEpoch || gen !== sessionGen) break;
        if (part.inlineData?.data && part.inlineData?.mimeType?.startsWith('audio/pcm')) {
          if (!firstAudioRecorded && lastTurnMarkAt && typeof performance !== 'undefined') {
            diagnostics.firstAudioLatencyMs = Math.round(performance.now() - lastTurnMarkAt);
            firstAudioRecorded = true;
          }
          playPcm(part.inlineData.data, part.inlineData.mimeType);
        }
      }
    }
    if (sc?.turnComplete || sc?.generationComplete) {
      if (sc?.turnComplete || (!sc?.turnComplete && firstAudioRecorded)) {
        diagnostics.turnsCompleted += 1;
        firstAudioRecorded = false;
        emit({
          type: 'diagnostic',
          event: 'turnComplete',
          turnsCompleted: diagnostics.turnsCompleted,
          chunksPlayed: diagnostics.chunksPlayed,
          underruns: diagnostics.underruns,
          firstAudioLatencyMs: diagnostics.firstAudioLatencyMs,
          lastToolExecMs: diagnostics.lastToolExecMs,
          lastQueueDelayMs: diagnostics.lastQueueDelayMs
        });
      }
      if (ws?.readyState === WebSocket.OPEN && mediaStream) {
        setState(VOICE_ADAPTER_STATES.LISTENING);
      }
    }
  }

  async function cleanupAudio() {
    stopPlayback();
    pcmBuffer16k = [];
    if (processor) { processor.onaudioprocess = null; processor.disconnect(); processor = null; }
    if (silentGain) { silentGain.disconnect(); silentGain = null; }
    if (audioCtx) { await audioCtx.close().catch(() => {}); audioCtx = null; }
    if (playCtx) { await playCtx.close().catch(() => {}); playCtx = null; }
    if (mediaStream) { mediaStream.getTracks().forEach((t) => t.stop()); mediaStream = null; }
    msgQueue = Promise.resolve();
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
    getDiagnostics() {
      return { ...diagnostics };
    },
    async connect() {
      if (ws && ws.readyState === WebSocket.OPEN && state === VOICE_ADAPTER_STATES.LISTENING) {
        return { ok: true, state };
      }
      connectStartedAt = typeof performance !== 'undefined' ? performance.now() : 0;
      setState(VOICE_ADAPTER_STATES.CONNECTING);
      let tokenData;
      const ac = new AbortController();
      const tokTimer = setTimeout(() => ac.abort(), TOKEN_TIMEOUT_MS);
      try {
        const res = await fetch(tokenEndpoint, { method: 'POST', signal: ac.signal });
        tokenData = await res.json();
        if (!res.ok) throw new Error(tokenData.error || `Token error (${res.status})`);
      } catch (err) {
        const msg = err.name === 'AbortError' ? 'Voice token request timed out.' : err.message;
        setState(VOICE_ADAPTER_STATES.ERROR, { error: msg });
        return { ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: msg };
      } finally {
        clearTimeout(tokTimer);
      }

      return new Promise((resolve) => {
        const myGen = ++sessionGen;
        let settled = false;
        const finish = (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(wsTimer);
          resolve(res);
        };
        const wsTimer = setTimeout(() => {
          if (myGen === sessionGen) {
            if (ws) { try { ws.close(); } catch {} ws = null; }
            setState(VOICE_ADAPTER_STATES.ERROR, { error: 'Gemini Live connection timed out.' });
            finish({ ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: 'Connection timed out' });
          }
        }, CONNECT_TIMEOUT_MS);

        const url = `${tokenData.wsEndpoint}?access_token=${encodeURIComponent(tokenData.token)}`;
        ws = new WebSocket(url);
        ws.onopen = () => {
          canceledToolIds.clear();
          ws.send(JSON.stringify({
            setup: {
              model: tokenData.model,
              generationConfig: {
                responseModalities: ['AUDIO'],
                thinkingConfig: { thinkingBudget: 0 }
              },
              realtimeInputConfig: {
                automaticActivityDetection: {
                  disabled: false,
                  startOfSpeechSensitivity: 'START_SENSITIVITY_LOW',
                  endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                  prefixPaddingMs: 100,
                  silenceDurationMs: 400
                }
              },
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
        };
        ws.onmessage = (ev) => {
          const enqueuedAt = typeof performance !== 'undefined' ? performance.now() : 0;
          msgQueue = msgQueue
            .then(async () => {
              await handleMessage(ev.data, myGen, enqueuedAt);
              if (!settled && state === VOICE_ADAPTER_STATES.LISTENING) {
                finish({ ok: true, state: VOICE_ADAPTER_STATES.LISTENING });
              }
            })
            .catch(() => {});
        };
        ws.onerror = () => {
          if (myGen !== sessionGen) return;
          setState(VOICE_ADAPTER_STATES.ERROR, { error: 'Gemini Live WebSocket error' });
          finish({ ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: 'WebSocket connection failed' });
        };
        ws.onclose = () => {
          if (myGen !== sessionGen) return;
          cleanupAudio();
          setState(VOICE_ADAPTER_STATES.READY);
          finish({ ok: false, state: VOICE_ADAPTER_STATES.READY, error: 'WebSocket closed before setup' });
        };
      });
    },
    async disconnect() {
      sessionGen += 1;
      await cleanupAudio();
      if (ws) { ws.close(); ws = null; }
      setState(VOICE_ADAPTER_STATES.READY);
      return { ok: true, state: VOICE_ADAPTER_STATES.READY };
    },
    async startListening() {
      const micPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      }).catch((err) => ({ __micErr: err }));
      const connPromise = this.connect();

      const [micResult, conn] = await Promise.all([micPromise, connPromise]);
      if (micResult?.__micErr) {
        await this.disconnect();
        setState(VOICE_ADAPTER_STATES.ERROR, { error: 'Microphone permission denied or unavailable.' });
        return { ok: false, state: VOICE_ADAPTER_STATES.ERROR, error: micResult.__micErr.message };
      }
      mediaStream = micResult;
      if (!conn.ok) {
        await cleanupAudio();
        return conn;
      }
      audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
      const actualRate = audioCtx.sampleRate || 16000;
      diagnostics.inputSampleRate = actualRate;
      const source = audioCtx.createMediaStreamSource(mediaStream);
      processor = audioCtx.createScriptProcessor(1024, 1, 1);
      silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      pcmBuffer16k = [];
      processor.onaudioprocess = (e) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const down = downsampleTo16k(e.inputBuffer.getChannelData(0), actualRate);
        for (let i = 0; i < down.length; i++) pcmBuffer16k.push(down[i]);
        while (pcmBuffer16k.length >= 1024) {
          const chunk = new Float32Array(pcmBuffer16k.splice(0, 1024));
          const pcm = floatTo16BitPCM(chunk);
          ws.send(JSON.stringify({
            realtimeInput: {
              audio: { mimeType: 'audio/pcm;rate=16000', data: bytesToBase64(pcm) }
            }
          }));
        }
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      setState(VOICE_ADAPTER_STATES.LISTENING);
      return { ok: true, state: VOICE_ADAPTER_STATES.LISTENING };
    },
    async stopListening() {
      sessionGen += 1;
      stopPlayback();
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
