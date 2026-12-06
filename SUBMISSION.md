# VoiceFlow Enterprise — Submission Summary

## Prototype Description
VoiceFlow Enterprise is a multilingual (English, Hindi, Hinglish) synthetic dealer-onboarding assistant. It combines real-time Gemini Live voice intake with a Gemini Enterprise A2A agent, strict draft validation, exact readback, separate authenticated human approval, and idempotent mock ERP persistence.

## Build Journey
- **M1**: Built local typed onboarding UI, validation (`DEMO-GST-XXX`), versioned confirmation, atomic JSON persistence, and idempotent retry.
- **M2**: Upgraded to an enterprise UI, integrated free-tier Gemini Live voice via server-minted ephemeral tokens, tuned audio pipeline (AEC, FIFO queue, `models/gemini-3.1-flash-live-preview` ~1s latency), and added automatic EN/HI/Hinglish adaptation.
- **M3**: Implemented A2A v0.3 JSON-RPC 2.0, Cloudflare Quick Tunnel isolation, Google-managed OAuth 2.0 verification (`aud`, `exp`, `openid email`, `ALLOWED_OAUTH_EMAIL`), separate `/approve/:requestKey` human approval, and per-context draft state.

## Technology Stack
- **Runtime**: Node.js (standard library `http`, `fs/promises`, `crypto`)
- **Frontend**: Vanilla HTML/CSS/ES Modules, Web Audio API, WebSockets
- **AI & Protocols**: Gemini Live API (`models/gemini-3.1-flash-live-preview`), Gemini Enterprise A2A v0.3 (JSON-RPC 2.0), Google OAuth 2.0
- **Testing**: `node:test` with isolated temporary storage (`VFE_DATA_DIR`)

## Verified Gemini Enterprise Integration Evidence
- **Live End-to-End**: Gemini Enterprise V2 completed `Royal Traders` onboarding through authenticated human approval (`/approve/<requestKey>`).
- **Persistence**: Mock ERP record count increased from `9` to `10`, with the same `VFE-` request ID displayed in both Gemini Enterprise and the local application.
- **Automated Suite**: `npm test` passes **21/21**.

## 90-Second Demo Recording Script
1. **0:00–0:15**: Show `http://127.0.0.1:5173` — explain synthetic dealer onboarding, typed fallback, and stored count (`10`).
2. **0:15–0:45**: Click **Start Voice**, speak in Hindi/Hinglish/English to populate `dealerName`, `city`, and `DEMO-GST-XXX`, then click **Review Draft** -> **Confirm & Submit**.
3. **0:45–1:15**: Switch to **Gemini Enterprise**, send a dealer onboarding prompt, show `input-required` readback + `/approve/<requestKey>` link, approve with owner passcode, and complete the turn.
4. **1:15–1:30**: Refresh local UI to show the matching `VFE-` request ID persisted in the mock ERP store.

## Required Submission Links
- **GitHub Repository URL**: Pending (local repo ready; not pushed)
- **Live Demo / Hosted URL**: Pending (currently using temporary Cloudflare Quick Tunnel)
- **Demo Video URL**: Pending (ready to record using script above)
