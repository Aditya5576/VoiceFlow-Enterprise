/**
 * Provider-independent voice adapter interface for VoiceFlow Enterprise.
 * M2 defines the contract and unavailable state only; no live AI or audio
 * provider is connected or simulated.
 */

export const VOICE_ADAPTER_STATES = Object.freeze({
  UNAVAILABLE: 'unavailable',
  READY: 'ready',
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
