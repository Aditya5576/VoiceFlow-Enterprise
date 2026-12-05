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
