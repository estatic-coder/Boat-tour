# Slice 4 Walkthrough — Guide Check-In & Missing-Guide Alert (Workflow 4)

- **Objective**: `mfe-guide-checkin` manifest + single-use QR verifier (`VALID`, `ALREADY_USED`, `EXPIRED`, `INVALID_SIGNATURE`, `WRONG_DEPARTURE`, `CANCELLED_DEPARTURE`), guide arrival confirmation, 30-min missing-guide alert with accelerated Redis demo clock, and Admin Alerts & Audit Log views.
- **Files Changed**: `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`, `services/tracking-ops/src/tracking-ops.service.ts`, `services/tracking-ops/test/tracking.test.ts`, `apps/web-shell/src/AdminOpsViews.tsx`.
- **Commands Run**: `pnpm typecheck && pnpm build && pnpm test`.
- **Actual Results**: `mfe-guide-checkin` built cleanly; `services/tracking-ops/test/tracking.test.ts` passed **2/2** tests (`verifyCheckin` VALID → ALREADY_USED replay, CANCELLED_DEPARTURE, INVALID_SIGNATURE, and `advanceDemoClockAndScan` 30-min `MISSING_GUIDE_30M` alert + audit log).
- **Known Issues**: 30-min missing-guide Postgres/Redis timer trigger awaits Docker Compose runtime.
