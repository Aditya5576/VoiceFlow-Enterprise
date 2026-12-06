# Decision Log

## Local synthetic M1
- Previous: pursue a local typed prototype first.
- New: keep M1 local, synthetic, and dependency-light.
- Reason: project rules defer voice/cloud and protect data.
- Alternatives: production ERP or cloud integration.
- Impact: no real data or deployment risk.
- Verification: server.js, README, and M1 tests.

## Retry identity
- Previous: Review generated a new key each time.
- New: persist confirmed draft/key; Retry reuses it; New Request creates a key.
- Reason: avoid duplicate submissions.
- Alternatives: rely only on backend rejection.
- Impact: safe reload and retry UX.
- Verification: frontend contract and backend idempotency tests.

## Test-data loss incident (confirmed)
- Previous: tests deleted dbFile in beforeEach.
- New: tests set VFE_DATA_DIR to a unique OS temp directory and assert normal storage is unchanged.
- Reason: old path was the application's real data/requests.json.
- Alternatives: backup/restore around tests; rejected as weaker isolation.
- Impact: tests cannot target normal application storage; prior missing rows are not reconstructed.
- Verification: storage-separation regression test; npm test 8/8.

## Unknowns (not decisions)
Competition deadline, Google eligibility, approved APIs/models, billing, and submission requirements are not present in workspace evidence.

## M1 checkpoint
- Previous: leave the initial local repository uncommitted while iterating.
- New: create the requested local checkpoint commit; do not push or deploy.
- Reason: M1 is accepted and eligibility clarification is pending.
- Alternatives: wait for the email before recording the local checkpoint.
- Impact: reproducible local handover without external release activity.
- Verification: focused safety scan, ignore rules, documentation review, and commit status.


## M2 — UI & Voice-Ready Foundation
- **What**: Upgraded `index.html` to a responsive enterprise layout with workflow stepper, conversation panel, disabled microphone UI, and dealer draft preview; added `voice-adapter.js` and `/voice-adapter.js` route in `server.js`.
- **Why**: Prepare the frontend and adapter contract for future voice integration while keeping typed fallback, idempotent retry, and no-fake-AI rules intact.
- **Impact**: Zero backend data-model changes; 9/9 focused tests pass in isolated temp storage.

## M2D — Real Gemini Live Voice Integration
- **What**: Added `POST /api/voice/token` in `server.js`, `createGeminiLiveProvider()` in `voice-adapter.js`, and live mic/transcript/draft wiring in `index.html` using `models/gemini-2.5-flash-native-audio-preview-12-2025`.
- **Why**: Enable real-time multilingual (EN/HI/Hinglish) voice onboarding on the free-tier Gemini Developer API while keeping `GEMINI_API_KEY` server-side and preserving human confirmation.
- **Impact**: Zero changes to mock ERP persistence or idempotency; all 6 stored requests preserved.

## M2E — Voice Bug Fixes & Workflow Safety
- **What**: Isolated submitted drafts (`resetDraftState()` when `state.requestId` is set), invalidated stale confirmations on edit, added `sanitizeTranscript()` to strip `<ctrlXX>` tokens, added `normalizeSpokenTaxId()` + stricter spoken-ID prompt, reduced `ScriptProcessorNode` buffer from `4096` to `1024` (~64ms), and fixed `test/core.test.js` Buffer byte comparison.
- **Why**: Prevent stale tax IDs/request IDs from carrying into new voice intakes, remove internal model tokens from UI transcripts, and reduce mic buffering latency.
- **Impact**: 12/12 tests pass in isolated temp storage; all 6 stored requests preserved.

## M2F — Voice Correction & Interruption Fix
- **What**: Added `stopPlayback()` on `serverContent.interrupted` (barge-in), `sessionGen` guard against delayed events from closed sessions, and explicit EN/HI/Hinglish single-field correction instructions in `voice-adapter.js`.
- **Why**: Outdated AI audio playback was not stopped on user barge-in, and delayed WebSocket events lacked session isolation.
- **Impact**: 13/13 tests pass; all 7 stored requests preserved.

## M2G — Voice Streaming Stability & Natural Conversation
- **What**: Added FIFO `msgQueue` for ordered Blob decoding, `decodePcm16ToFloat32()` + `parsePcmSampleRate()`, 40ms playback jitter lead, `echoCancellation`/`noiseSuppression`/`autoGainControl`, zero-gain mic sink, `realtimeInputConfig.automaticActivityDetection`, `turnComplete`/`generationComplete` handling, full `playCtx` disposal, and non-sensitive latency/underrun diagnostics.
- **Why**: Out-of-order `Blob.text()` decoding, missing AEC/zero-gain sink, and default aggressive VAD caused speech breaks, false interruptions from speaker feedback, and leaked `AudioContext`s.
- **Impact**: 15/15 tests pass in isolated temp storage; all 7 stored requests preserved. Natural audio playback awaits manual browser verification.

## M2H — Low-Latency Voice & Conversation State Fix
- **What**: Added `buildToolResponse()` returning `{ ok, currentDraft, missingFields }`, handled `toolCallCancellation.ids` + `responseEpoch` stale-turn guards, prioritized tool calls before PCM decoding in `handleMessage`, tuned VAD to `400ms` (`END_SENSITIVITY_HIGH`) with `thinkingConfig: { thinkingBudget: 0 }`, and added latency/tool/queue timing diagnostics.
- **Why**: Empty `{ ok: true }` tool responses caused Gemini to re-ask for already-captured tax IDs, `700ms` VAD + default thinking increased turn latency, and missing `toolCallCancellation` / `responseEpoch` guards allowed delayed turns to clash with newer corrections.
- **Impact**: 17/17 isolated tests pass; live server runtime data preserved unchanged.

## M2I — Critical Live Voice Performance Debugging
- **What**: Chrome CDP investigation + fixes: parallel `getUserMedia` + `connect()` awaiting `setupComplete`, 8s token / 10s WS timeouts, fault-tolerant `msgQueue` (`.catch(() => {})`), `downsampleTo16k()` with `realtimeInput.audio`, `generationComplete` turn metrics, coalesced transcript bubbles, and space-preserving `sanitizeTranscript()`.
- **Why**: Pre-`setupComplete` audio frames wasted startup time (~3213ms -> ~1294ms), unprotected `msgQueue` risked permanent hangs, missing timeouts could hang `CONNECTING`, and per-token transcript nodes flooded the DOM (27 divs -> 4 divs).
- **Impact**: Verified in Chrome CDP (`1568ms` speech-end to first PCM chunk, `1ms` tool response, `257` smooth audio chunks); 17/17 tests pass; 8 stored requests preserved unchanged.

## M2J — Automatic Multilingual Voice Response
- **What**: Updated `SYSTEM_INSTRUCTION` in `voice-adapter.js` to match the user's current language (English, natural spoken Hindi, or natural Hinglish), adapt on mid-conversation language switches, and preserve `dealerName`, `city`, and `taxIdentifier` verbatim.
- **Why**: Gemini understood Hindi input but defaulted to English replies.
- **Impact**: Zero added API calls, latency, or audio pipeline changes; 17/17 tests pass; all 9 stored requests preserved.

## M2K — Final Voice Latency Regression Fix
- **What**: Switched default `LIVE_MODEL` in `server.js` from `models/gemini-2.5-flash-native-audio-preview-12-2025` to `models/gemini-3.1-flash-live-preview` after controlled A/B benchmarking across 3-turn EN/HI/Hinglish sessions.
- **Why**: A/B testing proved `2.5-flash-native-audio-preview-12-2025` degraded across multi-turn tool calls (`1.5–2.1s` -> `2.6–4.3s` -> `5.7–8.8s`) regardless of prompt length, `NON_BLOCKING` tools, or `contextWindowCompression`, whereas `3.1-flash-live-preview` maintained `1017–1079ms` first-audio latency across all 3 turns and natively adapted EN/HI/Hinglish replies.
- **Impact**: Chrome CDP verified `663ms` first-audio latency (`2ms` tool exec, `0ms` queue delay); 17/17 tests pass; all 9 stored records preserved.

## M3A — Gemini Enterprise A2A Integration
- **What**: Added `a2a.js`, `agent-card.json`, `GET /.well-known/agent-card.json` / `/.well-known/agent.json`, and `POST /a2a` JSON-RPC 2.0 (`message/send`, `tasks/get`) in `server.js` with optional `A2A_AUTH_TOKEN` Bearer auth.
- **Why**: Enable Gemini Enterprise "Custom agent via A2A" registration while keeping all M1/M2 safeguards (validation, exact readback, `confirmed: true` + matching `draftVersion`/`confirmationVersion` + `requestKey`, and idempotent persistence) intact.
- **Impact**: 18/18 isolated tests pass; all 9 stored records preserved. Requires a public HTTPS URL (`VFE_PUBLIC_URL`) before pasting into Gemini Enterprise.

## M3B — Secure Free HTTPS Tunnel Readiness
- **What**: Added `isTunneledRequest(req)` endpoint isolation, fail-closed `A2A_AUTH_TOKEN` enforcement + 30/min rate limit on tunneled `/a2a`, server-issued `confirmationToken` challenge in `a2a.js`, and `generate-agent-card.mjs`.
- **Why**: Cloudflare Quick Tunnel forwards traffic via `127.0.0.1`, so checking headers (`cf-connecting-ip`, `x-forwarded-for`, `Host`) is required to prevent exposing `/api/voice/token` or `/api/requests` and to stop autonomous callers from forging `confirmed: true`.
- **Impact**: 18/18 isolated tests pass; 9 stored records preserved. No tunnel started yet (`cloudflared` not installed; awaiting owner approval).

## M3C — Secure HTTPS Tunnel Activation
- **What**: Installed `cloudflared` 2026.12.0, generated `A2A_AUTH_TOKEN` in `.env`, updated `server.js` to emit `https` Agent Card URLs when `x-forwarded-proto` / tunnel is active, launched Cloudflare Quick Tunnel (`https://boats-articles-variation-potter.trycloudflare.com`), and generated `agent-card.json` with `bearerAuth`.
- **Why**: Provide a ₹0 public HTTPS A2A endpoint for Gemini Enterprise import without exposing `/api/voice/token`, `/api/requests`, or unauthenticated `/a2a`.
- **Impact**: Verified live over public HTTPS (`200` card, `401` unauth `/a2a`, `403` tunneled `/api/*`, `200` auth `/a2a` `input-required`); `npm test` 18/18 pass; 9 stored records preserved.

## M3E — Secure OAuth Integration
- **What**: Added `oauth.js` (`GET/POST /oauth/authorize`, `POST /oauth/token` with PKCE `S256`, HTTP Basic/form auth, exact Google redirect allowlist, bounded maps, 30/min rate limit), replaced AI-returned `confirmationToken` with separate owner-authenticated `/approve/:requestKey` in `a2a.js`, and updated `agent-card.json` to `oauth2` (`authorizationCode`).
- **Why**: Gemini Enterprise Custom A2A requires OAuth 2.0 Authorization Code flow; additionally, returning confirmation tokens to an AI caller risked autonomous confirmation bypass.
- **Impact**: `npm test` 19/19 pass; live HTTPS verification passed (`200` card/token, `302` consent, `400` bad redirect/replay, `401` unauth `/a2a`, `200` auth `/a2a` `requiresHumanApproval: true`); 9 stored records preserved.

## M3F — Fix Live Gemini Enterprise OAuth Failure (Diagnostics & Compatibility)
- **What**: Added sanitized `[OAUTH]` stage/status/error logging (zero secrets), `refresh_token` issuance + `grant_type=refresh_token` support, RFC 8414 `GET /.well-known/oauth-authorization-server`, case-insensitive `Basic` header matching, and `isAllowedRedirectUri()` matching origin+pathname on allowlisted Google redirect URIs.
- **Why**: Prior server (`task-497`) lacked HTTP request logging, so the exact post-passcode stage could not be observed; adding `refresh_token`, `.well-known/oauth-authorization-server`, and sanitized stage logging resolves common Google OAuth connector incompatibilities and pinpoints any remaining callback/token mismatch on reproduction.
- **Impact**: `npm test` 19/19 pass; live HTTPS tunnel URL (`https://boats-articles-variation-potter.trycloudflare.com`) and all 9 stored records preserved unchanged.

## M3G — Fix Double-Submit on OAuth Consent Form
- **What**: Added client-side double-submit disable guard (`consentForm`) + timestamped `redirectPath` diagnostics in `oauth.js`.
- **Why**: `task-538.log` proved both owner OAuth attempts fired two immediate `POST /oauth/authorize` requests (`302` followed by `400 invalid_or_expired_csrf`), aborting the first `302` callback so `/oauth/token` was never called.
- **Impact**: Prevents browser double-POST from overwriting the `302` redirect; `npm test` 19/19 pass; tunnel URL and 9 records preserved.

## M3K — Google-Managed OAuth Integration
- **What**: Added `createGoogleTokenVerifier()` in `oauth.js`, enforced fail-closed Google OAuth verification on tunneled `POST /a2a` in `server.js`, and updated `a2a.js` / `agent-card.json` to advertise Google OAuth endpoints + `openid email` scopes.
- **Why**: Avoid custom OAuth `widgetStoreUserAuthorization` `400 INVALID_ARGUMENT` incompatibility in Gemini Enterprise while strictly verifying audience, expiry, scopes, and allowlisted user email.
- **Impact**: `npm test` 20/20 pass; tunnel URL and all 9 stored records preserved. Owner must add `ALLOWED_OAUTH_EMAIL=<gmail>` to `.env` and restart `server.js` (or wait—let's remind owner!) before Gemini Enterprise Authorize test.

## M3I — A2A Response Schema Fix
- **What**: Added `kind: "task"` to `Task` and `kind: "message"`, `messageId`, `taskId`, and `contextId` to `Task.status.message` in `a2a.js` `makeTask()`, plus `tasks/get` & `SendMessageResponse` schema assertions in `test/core.test.js`.
- **Why**: Gemini Enterprise verified Google OAuth (`google_token_verify ok:true`) and reached `/a2a`, then rejected `SendMessageResponse` because `Task.status.message.messageId` (and A2A v0.3 `kind` discriminators) were missing.
- **Impact**: `npm test` 20/20 pass; server restarted preserving tunnel URL (`https://boats-articles-variation-potter.trycloudflare.com`) and all 9 stored records.

## M3J — Fix Enterprise Conversation State
- **What**: Added `a2aContextDrafts` (isolated by `contextId`/`taskId`, bounded 500 entries, 10m TTL), expanded text regexes for `"is/to"` corrections, invalidated approvals with fresh `requestKey` + `draftVersion` on edits, cleared completed context drafts, and added sanitized `[A2A]` trace logs.
- **Why**: `extractDealerPayloadFromParts()` previously only read the current message's `parts`, so follow-up corrections or Gemini Enterprise's `"Action Confirmed"` turn wiped out prior dealer fields (`dealerName`, `city`, `taxIdentifier`).
- **Impact**: `npm test` 21/21 pass; server restarted preserving OAuth, tunnel (`https://boats-articles-variation-potter.trycloudflare.com`), and all 9 stored records.

## M5 — Submission Readiness
- **What**: Prepared `.env.example`, `README.md`, and `SUBMISSION.md`; verified `.gitignore` protects `.env` and `data/requests.json`; documented ₹0 reviewer-access options.
- **Why**: Make the repository safe and ready for public GitHub submission, demo recording, and hackathon judging without exposing secrets or runtime data.
- **Impact**: Zero code/tunnel/OAuth changes; all 10 stored records preserved.
