# Antigravity Walkthrough — Slice 4: Guide Check-In MFE & Admin Alerts / Audit Console

## Objective
Build `apps/mfe-guide-checkin` (camera QR scanner via `jsQR` with manual entry fallback, manifest state, distinct outcomes for `VALID`, `ALREADY_CHECKED_IN`, `EXPIRED`, `INVALID`, `WRONG_DEPARTURE`, `CANCELLED_DEPARTURE`, optimistic `"I've arrived"` and `"Ready to depart"`) alongside Admin Missing-Guide Alerts, Audit Log, Bookings table, and Mock SMS/Email Sink viewer.

## Files Changed
- `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`
- `apps/mfe-guide-checkin/vite.config.ts`
- `apps/web-shell/src/AdminOpsViews.tsx`

## Commands Run
```bash
pnpm --filter @excursions/mfe-guide-checkin build
E2E_BASE_URL=http://127.0.0.1:6173 ./node_modules/.bin/playwright test --reporter=list
```

## Real Results
- `mfe-guide-checkin` build: exited `0` (`dist/assets/__federation_expose_GuideCheckinApp-BPaxfYkD.js`, `285.12 kB`).
- Playwright `Role Guard & Guide Check-In Screen` + Axe audit: **PASSED** (`0` serious/critical violations on Guide Gate).
- Real screenshot captured: `docs/screenshots/wf4-guide-gate.png` (`83K`).

## Known Issues
- Device camera stream (`getUserMedia`) cannot run against a physical webcam inside headless Linux sandbox; manual ticket input and all check-in result states work end-to-end.
