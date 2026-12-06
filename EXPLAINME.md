# VoiceFlow Enterprise — Owner Guide

## What we are building
A small local demo that helps a field representative type dealer details, read them back, confirm them, and save one synthetic request safely.

## What the parts do
| Part | Simple meaning |
|---|---|
| Browser HTML | The form and buttons |
| JavaScript | Remembers the draft and sends it |
| Node.js server | Checks and saves requests |
| JSON file | Local pretend ERP storage |
| Tests | Automatic safety checks |

## How it works
```
Type details -> Review -> Confirm and submit -> Save
                                  |             |
                           Retry same key   New Request -> new key
```
The confirmed draft is kept in the browser so reload can still retry the same request.

## Bugs explained
The old Review button made a new identity every time, so retry became a second request. Retry now reuses the old identity; only New Request makes a new one. URLs with tracking text used to look unknown; the server now ignores the query part. Tests once erased the real JSON file; they now work in a unique temporary folder.

## Decisions
We chose local temporary test storage because tests must be safe to repeat. We kept confirmation and idempotency because they prevent accidental duplicates.

## Pending
M1 is accepted. Voice, Gemini, cloud, deployment, and public demo work are not done. The Hack2skill eligibility email was sent; its response and the competition deadline remain pending.

## Start and test
Run `npm start`, open `http://127.0.0.1:5173`, then run `npm test`. Use synthetic values such as Sunrise Traders, Pune, and DEMO-GST-001.


## M2 UI & Voice-Ready Foundation
- Added a responsive enterprise layout in `index.html` with a 4-step workflow indicator (Draft, Review, Confirmed, Submitted), live Dealer Draft Preview, Conversation Panel, and a clearly disabled Microphone interface.
- Added `voice-adapter.js` as a provider-independent interface that reports `unavailable` until a real voice provider is integrated (no fake AI).
- Kept typed fallback, review, confirmation, idempotent retry, and New Request behavior intact.

## M2D Real Gemini Live Voice Integration
- Added `POST /api/voice/token` in `server.js` to mint short-lived ephemeral tokens from `.env` (`GEMINI_API_KEY`) without ever exposing the permanent key to the browser.
- Extended `voice-adapter.js` with `createGeminiLiveProvider()` for real-time 16kHz mic streaming, 24kHz AI audio playback, English/Hindi/Hinglish transcription, and `update_dealer_draft` tool calls.
- Kept typed fallback, manual edits, and explicit human confirmation (`Review Draft` -> `Confirm & Submit`) mandatory.

## M2G Voice Streaming Stability & Natural Conversation
- Fixed out-of-order audio decoding by chaining WebSocket messages through a strict FIFO promise queue (`msgQueue`).
- Enabled browser echo cancellation, noise suppression, and auto-gain control (`echoCancellation`, `noiseSuppression`, `autoGainControl`) and routed mic processing through a zero-gain node so speaker audio does not loop back or cause false interruptions.
- Configured Gemini Live VAD (`START_SENSITIVITY_LOW`, `END_SENSITIVITY_LOW`, `silenceDurationMs: 700`), added a 40ms playback jitter lead, dynamic input/output sample-rate handling, and full `AudioContext` cleanup on stop/restart.

## M2H Low-Latency Voice & Conversation State Fix
- Reduced VAD end-of-speech hold from 700ms to 400ms (`END_SENSITIVITY_HIGH`) and set `thinkingBudget: 0` to cut response turn time without sacrificing audio stability.
- Returned authoritative `currentDraft` and `missingFields` in every `update_dealer_draft` tool response so the AI never re-asks for valid fields already in the draft.
- Added `toolCallCancellation` and `responseEpoch` tracking so interrupted/outdated turns never override newer user corrections.

## M2I Critical Live Voice Performance Debugging
- Investigated via live Chrome DevTools Protocol (`Network.webSocketFrame*`, `Runtime`, `Log`) with synthesized speech audio (`test_speech_lead_sil.wav`).
- Fixed pre-`setupComplete` audio streaming and sequential mic+token startup by running `getUserMedia` and `connect()` in parallel and awaiting `setupComplete` with explicit 8s/10s timeouts.
- Added `.catch(() => {})` on `msgQueue` so one bad frame never hangs the listener, added `downsampleTo16k()` (`audio/pcm;rate=16000`), coalesced streaming transcript DOM bubbles, and fixed inter-word spacing in `sanitizeTranscript()`.

## M2K Final Voice Latency Regression Fix
- Controlled A/B testing across English, Hindi, and Hinglish showed M2J's multilingual prompt did not cause the 5–8s delay; `gemini-2.5-flash-native-audio-preview-12-2025` itself degraded on multi-turn tool calls (1.5s -> 2.7s -> 5.7–8.5s), even with compact prompts, `NON_BLOCKING` tools, and `contextWindowCompression`.
- Switching `LIVE_MODEL` in `server.js` to free-tier `models/gemini-3.1-flash-live-preview` held ~1.0s first-audio latency across all 3 EN/HI/Hinglish turns (`1036ms`, `1079ms`, `1017ms`) with automatic Hindi/Hinglish responses, and verified `663ms` first-audio latency in live Chrome CDP.

## M3A Gemini Enterprise A2A Integration
- Added `a2a.js` implementing A2A v0.3 JSON-RPC 2.0 (`message/send`, `tasks/get`) connected to our existing dealer validation, normalized draft readback, explicit confirmation, and idempotent `submit()` pipeline.
- Added `GET /.well-known/agent-card.json` (and `/.well-known/agent.json`) plus a static `agent-card.json` template for the Gemini Enterprise "Custom agent via A2A" import screen.
- Optional bearer authentication (`A2A_AUTH_TOKEN`) is supported without exposing any API keys.

## M3B Secure Free HTTPS Tunnel Readiness
- Added `isTunneledRequest(req)` in `server.js` to block tunneled access to `/api/voice/token`, `GET /api/requests`, and `POST /api/requests` (`403`), enforce `A2A_AUTH_TOKEN` fail-closed on tunneled `/a2a` (`503`/`401`), and rate-limit `/a2a` (30 req/min).
- Hardened `a2a.js` with server-issued single-use `confirmationToken` challenges so an external agent cannot forge `confirmed: true` in one turn.
- Added `generate-agent-card.mjs` to generate `agent-card.json` for a Cloudflare Quick Tunnel URL once `cloudflared` is installed with owner approval.

## M3C Secure HTTPS Tunnel Activation
- Installed `cloudflared` 2026.12.0 via `winget`, generated a random 64-char hex `A2A_AUTH_TOKEN` in `.env` (never printed), and started the free Quick Tunnel (`https://boats-articles-variation-potter.trycloudflare.com`).
- Generated `agent-card.json` advertising `securitySchemes.bearerAuth` (`http` / `bearer`) and verified over public HTTPS that `/.well-known/agent-card.json` returns `200`, unauthenticated `/a2a` returns `401`, tunneled `/api/voice/token` and `/api/requests` return `403`, and authenticated `/a2a` returns `input-required` with `confirmationToken`.

## M3E Secure OAuth Integration
- Added `oauth.js`: a self-contained OAuth 2.0 Authorization Code provider supporting PKCE `S256`, `state` preservation, exact `redirect_uri` allowlist (`https://vertexaisearch.cloud.google.com/oauth-redirect`), single-use CSRF-protected consent (`GET/POST /oauth/authorize`), HTTP Basic & form client authentication (`POST /oauth/token`), single-use auth-code replay protection, bounded storage (500 entries max), and rate limiting (30 req/min).
- Fixed A2A human confirmation (`a2a.js`): removed AI-echoed `confirmationToken` from A2A payloads and added separate authenticated human approval at `/approve/:requestKey` requiring `OAUTH_ADMIN_PASSCODE`, bound to the exact normalized draft and `requestKey`.
- Updated `agent-card.json` to advertise `securitySchemes.oauth2` (`authorizationCode` flow) on the active tunnel.

## M3K Google-Managed OAuth Integration
- Switched Gemini Enterprise A2A authentication to Google-managed OAuth (`https://accounts.google.com/o/oauth2/v2/auth` and `https://oauth2.googleapis.com/token`, scopes `openid email`).
- Added `createGoogleTokenVerifier()` in `oauth.js` to validate every tunneled `POST /a2a` Bearer token against Google `tokeninfo` for exact Client ID audience (`aud`/`azp`), expiry, `openid email` scopes, `email_verified`, and `ALLOWED_OAUTH_EMAIL` allowlist (fail-closed if unconfigured).
- Updated `agent-card.json` and preserved separate human draft approval (`/approve/:requestKey`), tunnel isolation, and all 9 stored records.

## M3I A2A Response Schema Fix
- Updated `makeTask()` in `a2a.js` to conform strictly to A2A v0.3 `Task` and `Message` schemas: added `kind: "task"` on `Task`, `kind: "message"`, `messageId`, `taskId`, and `contextId` on `Task.status.message` across all states (`input-required`, `completed`, `failed`, and `tasks/get`).

## M3J Fix Enterprise Conversation State
- Added per-context draft state (`a2aContextDrafts`, bounded & 10-min TTL) keyed by `contextId` (or `taskId`) so follow-up turns (such as partial corrections or Gemini Enterprise's `"Action Confirmed"`) preserve existing dealer fields instead of losing them.
- Draft edits automatically bump `draftVersion` and mint a new `requestKey` requiring fresh human approval at `/approve/<requestKey>`; `"Action Confirmed"` text alone never authorizes persistence.
- Added sanitized `[A2A]` logging (`method`, `hasTaskId`, `hasContextId`, `partKinds`, `extractedKeys`, `hasCtxDraft`).

## M5 Submission Readiness
- Prepared `.env.example` (placeholders only), `README.md`, and `SUBMISSION.md` (with 90-second demo script and verified `9 -> 10` Gemini Enterprise `Royal Traders` evidence).
- Verified `.gitignore` blocks `.env`, `data/requests.json`, and `*.log` before any public GitHub push.
