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
