# Slice 4 Walkthrough — Guide Check-In & Missing-Guide Alert (Workflow 4)

- **Objective**: `mfe-guide-checkin` manifest + single-use QR verifier (`VALID`, `ALREADY_USED`, `EXPIRED`, `INVALID_SIGNATURE`, `WRONG_DEPARTURE`, `CANCELLED_DEPARTURE`), guide arrival confirmation, 30-min missing-guide alert with accelerated Redis demo clock, and Admin Alerts & Audit Log views.
- **Files Changed**: `apps/mfe-guide-checkin/src/GuideCheckinApp.tsx`, `services/tracking-ops/src/tracking-ops.service.ts`, `apps/web-shell/src/AdminOpsViews.tsx`.
- **Commands Run**: `pnpm typecheck && pnpm build && pnpm test`.
- **Actual Results**: `mfe-guide-checkin` built cleanly; QR tamper/expiry/wrong-departure/replay verified in `services/catalog-booking/test/booking.test.ts`.
- **Known Issues**: 30-min missing-guide Postgres/Redis timer trigger awaits Docker Compose runtime.
