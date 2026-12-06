# VoiceFlow Enterprise KT

## Identity and scope
Local M1 synthetic dealer-onboarding prototype. Competition deadline: not provided in workspace (unresolved). No voice, Gemini, cloud, ERP, billing, deployment, Bloom changes, real dealer data, or secrets.

## Architecture
`index.html` is a responsive enterprise browser UI using `localStorage` for confirmed retry state, with workflow status indicators, dealer draft preview, conversation panel, and disabled microphone interface. `voice-adapter.js` defines the minimal provider-independent voice adapter interface (`createVoiceAdapter`, `VOICE_ADAPTER_STATES`) defaulting to `unavailable` without simulating AI. `server.js` is a Node.js standard-library HTTP server with validation, versioned confirmation, atomic JSON persistence, request IDs, idempotent keys, and `/voice-adapter.js` serving. Tests use Node's built-in runner and a unique OS temp data directory via `VFE_DATA_DIR`.

Workspace: `E:\My Ai\VoiceFlow-Enterprise`; Git `main`, independent local repository. Local checkpoint commit created; Hack2skill eligibility clarification email has been sent and response is pending.

## Implemented and evidence
Typed draft/readback, explicit confirmation, retry with the original key and payload, explicit New Request, reload persistence, concurrent duplicate protection, query-parameter-safe routing, and real-time Gemini Live voice (`models/gemini-2.5-flash-native-audio-preview-12-2025` via `POST /api/voice/token`). `npm test`: 12/12 passed in isolated temp storage. Manual browser verification passed: Royal Traders, Bangalore, `DEMO-GST-007` submitted via voice with fresh request ID, confirmation v1, and stored count increasing from 6 to 7.

## Bugs and fixes
Review previously generated a new UUID on each review; retry now persists and reuses confirmed state. Raw URL matching rejected query URLs; routing now uses `URL.pathname`. Tests previously deleted normal storage; tests now use unique temp storage and assert normal storage is unchanged.

## Limitations and Google questions
No production integration or hosted URL. Google eligibility, exact competition deadline, allowed APIs/models, billing requirements, and submission artifacts remain unresolved and must be confirmed by the owner/organizer.

## Security and agent rules
Synthetic data only; no secrets/PII; local-only; preserve user data; one active writer; no deployment/push; never test against normal storage; never invent evidence.

## Milestones
M1 accepted. M2A–M2K voice & workflow safety completed (`models/gemini-3.1-flash-live-preview`). M3A–M3J Gemini Enterprise A2A Integration, Cloudflare Quick Tunnel, Google-managed OAuth 2.0, and separate `/approve/:requestKey` human approval completed and verified live (`Royal Traders` persisted, stored count `9 -> 10`, matching `VFE-` ID in Gemini Enterprise and local UI; `npm test` 21/21 pass). M5 submission readiness prepared (`.env.example`, `README.md`, `SUBMISSION.md`). M4 owner receipt / public push pending.

## Next task
Await Hack2skill eligibility clarification before any M2 design.

See PROJECT_KT.md for the compact legacy summary.

