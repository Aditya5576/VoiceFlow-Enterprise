# VoiceFlow Enterprise KT

## Identity and scope
Local M1 synthetic dealer-onboarding prototype. Competition deadline: not provided in workspace (unresolved). No voice, Gemini, cloud, ERP, billing, deployment, Bloom changes, real dealer data, or secrets.

## Architecture
`index.html` is a responsive enterprise browser UI using `localStorage` for confirmed retry state, with workflow status indicators, dealer draft preview, conversation panel, and disabled microphone interface. `voice-adapter.js` defines the minimal provider-independent voice adapter interface (`createVoiceAdapter`, `VOICE_ADAPTER_STATES`) defaulting to `unavailable` without simulating AI. `server.js` is a Node.js standard-library HTTP server with validation, versioned confirmation, atomic JSON persistence, request IDs, idempotent keys, and `/voice-adapter.js` serving. Tests use Node's built-in runner and a unique OS temp data directory via `VFE_DATA_DIR`.

Workspace: `E:\My Ai\VoiceFlow-Enterprise`; Git `main`, independent local repository. Local checkpoint commit created; Hack2skill eligibility clarification email has been sent and response is pending.

## Implemented and evidence
Typed draft/readback, explicit confirmation, retry with the original key and payload, explicit New Request, reload persistence, concurrent duplicate protection, and query-parameter-safe routing. `npm test`: 8/8 passed after isolation fix. Live checks previously returned root/API `200` with `utm_source`.

## Bugs and fixes
Review previously generated a new UUID on each review; retry now persists and reuses confirmed state. Raw URL matching rejected query URLs; routing now uses `URL.pathname`. Tests previously deleted normal storage; tests now use unique temp storage and assert normal storage is unchanged.

## Limitations and Google questions
No production integration or hosted URL. Google eligibility, exact competition deadline, allowed APIs/models, billing requirements, and submission artifacts remain unresolved and must be confirmed by the owner/organizer.

## Security and agent rules
Synthetic data only; no secrets/PII; local-only; preserve user data; one active writer; no deployment/push; never test against normal storage; never invent evidence.

## Milestones
M1 accepted by automated reports and owner browser testing; checkpoint prepared. M2 UI & Voice-Ready Foundation completed (enterprise UI, conversation panel, disabled mic interface, draft preview, workflow stepper, provider-independent `voice-adapter.js`); live voice/Gemini integration remains pending. M3 public/demo artifacts pending. M4 owner receipt pending.

## Next task
Await Hack2skill eligibility clarification before any M2 design.

See PROJECT_KT.md for the compact legacy summary.

