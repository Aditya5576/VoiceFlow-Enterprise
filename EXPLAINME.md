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
