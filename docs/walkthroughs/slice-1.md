# Slice 1 Walkthrough — Book & QR Pass (Workflow 1)

- **Objective**: Same-day & language filters, atomic Redis Lua seat decrement + compensation on failure, idempotent mock payment (`Idempotency-Key`), HMAC-SHA256 QR pass (zero PII), transactional outbox (`seat.booked`, `booking.confirmed`).
- **Files Changed**: `services/catalog-booking/src/redis-seats.ts`, `services/catalog-booking/src/catalog-booking.service.ts`, `services/catalog-booking/src/catalog-booking.controller.ts`, `packages/observability/src/qr.ts`, `packages/observability/src/messaging.ts`, `apps/mfe-tour-search/src/TourSearchApp.tsx`, `services/catalog-booking/test/booking.test.ts`.
- **Commands Run**: `pnpm test` (`vitest run`).
- **Actual Results**: `services/catalog-booking/test/booking.test.ts` passed **5/5** tests (concurrent final-seat race via atomic Lua mock, payment failure seat compensation, `Idempotency-Key` replay returning existing booking without extra seat decrement, HMAC QR verification/tamper/expiry/wrong-departure/replay, alternative matching).
- **Known Issues**: Full Postgres/Redis/Redpanda container round-trip awaits `make up` on Docker host.
