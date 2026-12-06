# VoiceFlow Enterprise

Multilingual (English, Hindi, Hinglish) dealer-onboarding prototype integrating **Gemini Live** real-time voice, **Gemini Enterprise A2A**, and a human-in-the-loop mock ERP store.

## Architecture
- **Frontend (`index.html`, `voice-adapter.js`)**: Zero-framework responsive enterprise UI with 4-step workflow status, live draft preview, conversation panel, typed fallback, and `localStorage` idempotent retry. Streams 16kHz PCM mic audio via server-minted ephemeral tokens (`models/gemini-3.1-flash-live-preview`).
- **Backend (`server.js`)**: Node.js standard-library HTTP server with field validation (`DEMO-GST-XXX`), versioned human confirmation, atomic JSON persistence (`data/requests.json`), and idempotent `requestKey` handling.
- **Gemini Enterprise A2A (`a2a.js`, `oauth.js`, `agent-card.json`)**: A2A v0.3 JSON-RPC 2.0 (`message/send`, `tasks/get`) with per-context draft isolation, Google-managed OAuth 2.0 token verification (`aud`, `exp`, `openid email`, `ALLOWED_OAUTH_EMAIL`), and separate authenticated human approval (`/approve/:requestKey`).

## Setup
1. Copy `.env.example` to `.env` and fill in your local credentials.
2. Start the server:
   ```bash
   node server.js
   ```
3. Open `http://127.0.0.1:5173` for the local voice & typed onboarding UI.

## Gemini Enterprise A2A Integration
1. Expose the local server over HTTPS (e.g., `cloudflared tunnel --url http://127.0.0.1:5173`).
2. Generate the Agent Card:
   ```bash
   node generate-agent-card.mjs https://<your-tunnel-domain> --google
   ```
3. In **Google Cloud Console -> Gemini Enterprise -> Agents -> Custom agent via A2A**, import `agent-card.json` and configure Google OAuth (`https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, scopes `openid email`).

## Security & Safeguards
- Permanent `GEMINI_API_KEY` stays server-side; browser receives single-use ephemeral tokens (`/api/voice/token` blocked over tunnels).
- Unrestricted `/api/requests` endpoints are blocked (`403`) over public tunnels.
- AI responses and `"Action Confirmed"` text cannot bypass human approval; persistence requires separate passcode-authenticated approval at `/approve/:requestKey`.

## Verified Test Results
- `npm test`: **21/21 passed** using isolated temporary storage (`VFE_DATA_DIR`), preserving normal application data.
