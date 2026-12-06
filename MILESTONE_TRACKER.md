# Milestones
| Milestone | Scope | Status |
|---|---|---|
| M1 | Local mock workflow and acceptance tests | ACCEPTED — checkpoint prepared; Hack2skill eligibility response pending |
| M2 | Eligible Gemini Enterprise integration, voice and mobile testing | PENDING |
| M3 | Reviewer-accessible prototype URL, public GitHub repo, demo video and prototype PDF | PENDING |
| M4 | Owner manually submits and saves receipt | PENDING |

- **M2 (UI & Voice-Ready Foundation)**: Completed — Enterprise responsive UI, conversation panel, disabled mic interface, draft preview, workflow status indicators, and provider-independent `voice-adapter.js` (`npm test` 9/9 pass). Live voice/Gemini integration remains pending.

- **M2D (Real Gemini Live Voice Integration)**: Completed — Server-side ephemeral token endpoint (`POST /api/voice/token`), `createGeminiLiveProvider()` in `voice-adapter.js`, and live mic/transcript/draft extraction in `index.html` (`models/gemini-2.5-flash-native-audio-preview-12-2025`). Manual browser mic/conversation verification pending owner test.

- **M2E (Voice Bug Fixes & Workflow Safety)**: Completed — Draft lifecycle isolation, `<ctrlXX>` transcript filtering, synthetic tax ID normalization, 1024-sample mic buffer, and 12/12 passing tests.
- **M2 Final Checkpoint**: Committed locally on `main`; manual browser voice verification passed (Royal Traders, Bangalore, `DEMO-GST-007`, stored count 6 -> 7, 12/12 tests pass).

- **M2F (Voice Correction & Interruption Fix)**: Completed — Barge-in audio stop, session generation guard, verbal correction prompt, and 13/13 passing tests.

- **M2G (Voice Streaming Stability & Natural Conversation)**: Completed — FIFO audio queue, AEC + zero-gain mic sink, 40ms playback jitter lead, VAD sensitivity tuning, full audio disposal, diagnostics, and 15/15 passing tests. Manual browser audio verification pending.

- **M2H (Low-Latency Voice & Conversation State Fix)**: Completed — Authoritative `currentDraft` tool responses, `toolCallCancellation` + `responseEpoch` guards, `400ms` VAD + `thinkingBudget: 0`, latency diagnostics, and 17/17 passing tests. Live browser retest pending.

- **M2I (Critical Live Voice Performance Debugging)**: Completed — Chrome CDP trace, startup cut (`3213ms` -> `1294ms`), `1568ms` speech-end to first audio chunk, fault-tolerant `msgQueue`, `downsampleTo16k()`, coalesced transcript UI, and 17/17 passing tests. Live multi-turn owner mic retest pending.

- **M2J (Automatic Multilingual Voice Response)**: Completed — Automatic EN/HI/Hinglish response adaptation in `SYSTEM_INSTRUCTION` with verbatim identifier preservation (`npm test` 17/17 pass).

- **M2K (Final Voice Latency Regression Fix)**: Completed — Controlled A/B benchmark across EN/HI/Hinglish proved `models/gemini-3.1-flash-live-preview` eliminates multi-turn tool latency spikes (`1017–1079ms` across all 3 turns; `663ms` in Chrome CDP; `npm test` 17/17 pass).

- **M3A (Gemini Enterprise A2A Integration)**: Completed locally — `a2a.js`, `agent-card.json`, `/.well-known/agent-card.json`, and `POST /a2a` JSON-RPC 2.0 (`npm test` 18/18 pass). Public HTTPS hosting required before importing into Gemini Enterprise.

- **M3B (Secure Free HTTPS Tunnel Readiness)**: Completed locally — Endpoint isolation, fail-closed `A2A_AUTH_TOKEN` + 30/min rate limit, server-issued `confirmationToken` anti-bypass, `generate-agent-card.mjs`, and 18/18 passing tests. `cloudflared` install & tunnel start awaiting owner approval.

- **M3C (Secure HTTPS Tunnel Activation)**: Completed — `cloudflared` 2026.12.0 installed, `A2A_AUTH_TOKEN` stored in `.env`, Quick Tunnel active (`https://boats-articles-variation-potter.trycloudflare.com`), `agent-card.json` generated with `bearerAuth`, public HTTPS checks + 18/18 tests pass. Ready for Gemini Enterprise import.

- **M3D (Gemini Enterprise Authentication Compatibility)**: Assessed — Static Bearer is not accepted directly in Gemini Enterprise's A2A auth UI; OAuth 2.0 Authorization Code flow (`Client ID`, `Client Secret`, `Authorization URL`, `Token URL`, `Scopes`, redirect `https://vertexaisearch.cloud.google.com/oauth-redirect`) is required. Minimal built-in ₹0 OAuth 2.0 endpoint designed, awaiting implementation approval.

- **M3E (Secure OAuth Integration)**: Completed — Built-in OAuth 2.0 Authorization Code + PKCE `S256` (`oauth.js`), separate authenticated human approval (`/approve/:requestKey`), `oauth2` Agent Card, live HTTPS + 19/19 isolated tests pass. Ready for Gemini Enterprise OAuth authorization & test.

- **M3F (Fix Live Gemini Enterprise OAuth Failure)**: Sanitized `[OAUTH]` diagnostics, `refresh_token` + `/.well-known/oauth-authorization-server` + `isAllowedRedirectUri()` added (`npm test` 19/19 pass). Ready for targeted owner retest in Gemini Enterprise.

- **M3G (OAuth Double-Submit Fix)**: Fixed duplicate `POST /oauth/authorize` (`400 invalid_or_expired_csrf`) seen in `task-538.log`; `npm test` 19/19 pass. Ready for single-click owner **Authorize** retest.

- **M3K (Google-Managed OAuth Integration)**: Completed — `createGoogleTokenVerifier()` (`aud`, `exp`, `openid email`, `email_verified`, `ALLOWED_OAUTH_EMAIL` fail-closed), updated `agent-card.json`, and 20/20 passing tests. Owner to add `ALLOWED_OAUTH_EMAIL` to `.env` and update Gemini Enterprise OAuth settings.

- **M3I (A2A Response Schema Fix)**: Completed — Added A2A v0.3 `kind: "task"`, `kind: "message"`, and `messageId` to `makeTask()` (`npm test` 20/20 pass; live Google OAuth verified `ok:true`). Ready for Gemini Enterprise retest.

- **M3J (Fix Enterprise Conversation State)**: Completed — Context-isolated `a2aContextDrafts`, partial correction merge + `draftVersion` bump, `"Action Confirmed"` anti-bypass preservation, sanitized `[A2A]` logs, and 21/21 passing tests.

- **M5 (Submission Readiness)**: Completed — `.env.example`, `README.md`, `SUBMISSION.md` prepared; `.gitignore` verified; `Royal Traders` live Gemini Enterprise E2E verified (`9 -> 10` records, `npm test` 21/21). Public GitHub push & demo video recording pending owner action.

- **Final Release Checkpoint**: Committed locally on `main`; secret scan clean (`0` hits); all 10 runtime records preserved. Ready for owner GitHub repo creation & push.
