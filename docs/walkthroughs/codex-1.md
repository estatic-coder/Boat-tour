# Codex step 1 — booking components (partial)

The objective is a durable booking saga with single-use tickets. The owner
approved v2 in CR-CODEX-009. The service lives in `services/booking-service`.
The Dockerfile, package and compiler/lint config support the NestJS entry point
in src/main.ts. api.ts, checkin.ts and ticket.ts implement ticket routes,
transactional check-in SQL and signed passes. seats.ts, payment.ts and replay.ts
provide reservation, compensation, payment and retry components. Tests are in
booking.test.ts. See docs/task-list.md and docs/contract-requests.md.

## Initial verification from services/booking-service

Installed dependencies locally with `npm install --no-audit --no-fund --ignore-scripts --package-lock=false`.
Ran `npm run lint && npm run typecheck && npm run build` successfully.

```text
All matched files use Prettier code style!
```

The sandbox denied a loopback connection. With local Compose Redis access,
the final run returned the following output (excerpt).

```text
$ TEST_REDIS_URL=redis://127.0.0.1:6379 node dist/booking.test.js
  ✔ 50 simultaneous requests for the last 7 seats (12.028685ms)
  ✔ injected payment failure compensates the reservation and reports failure (0.69393ms)
  ✔ move releases old seats only after successful commit callback (0.687479ms)
ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
```

The concurrency test checks seven Redis reservations and 43 denials. Commit
callbacks and receipt storage are fixtures. Ticket state tests use fixture
rows. The live Compose database still uses v1. No Postgres transaction,
end-to-end booking, live HTTP or container build was verified. The health
route reports process liveness only.

## Follow-up baseline integration

Added booking transactions in src/bookings.ts, an outbox helper in src/storage.ts
and create, refund and reschedule handlers in src/api.ts and src/main.ts.
Updated checkin.ts and seats.ts. Added compose.test.yaml, integration.sh,
src/integration.ts and the package test:integration script. The fixture stack
runs OpenCode migrations 001 and 002 and its seed in disposable Postgres and
Redis containers. Only the test maps the older seat column and omits writes
to the missing update timestamp, check-in timestamp and outbox key columns.

Ran npm run lint, npm run typecheck, npm run build and bash integration.sh.
Final run excerpts from the two Node test processes follow.

```text
ℹ tests 15
ℹ pass 15
ℹ fail 0
▶ OpenCode SQL fixtures in isolated Compose
  ✔ 50 requests for two seats leave both stores at zero (54.496457ms)
  ✔ payment rollback and failure audit (8.805942ms)
  ✔ concurrent payment replay and one check-in (25.798933ms)
  ✔ reschedule conserves seats, refunds difference, and replays once (16.834887ms)
  ✔ Nest booking API enforces roles, replays, and keeps QR out of audit (119.518813ms)
ℹ tests 6
ℹ pass 6
ℹ fail 0
```

The 50 callers exercised the booking service directly. The HTTP test used
NestJS on a loopback port. Both used real isolated Postgres and Redis.
The audit entry stores a response snapshot without the QR. Replay rebuilds
the pass from the ticket. See CR-CODEX-010 for OpenCode confirmation.

Pending work includes the production migration run, payout rule, booking
reads, container build and full demo integration. No Stage 0b feature work
or latency measurement was started. Only contracts-v1 was present locally.
The origin lookup for refs/tags/contracts-v2 returned exit status 2.

## Booking reads and payout follow-up

Added paginated reads, owner passes and payout scanning in src/api.ts,
src/bookings.ts, src/main.ts and src/payouts.ts. Updated src/integration.ts,
Dockerfile, .dockerignore, compose.test.yaml, integration.sh and npm metadata.
The payout worker records a single PENDING flat amount per completed departure
when GUIDE_PAYOUT_INR is set. Unconfigured amounts stay HELD at zero for
manual review. No money transfers are performed.

Ran npm run typecheck, npm run lint, npm run build and bash integration.sh --image.
The Docker liveness check ran against the built container. HTTP transaction
tests ran on the fixture adapter as above. The image build reported six npm
dependency findings (five moderate, one high). No production migration run.

```text
Successfully built a1939f73fd5b
Container booking-test-da918d4e767a-booking-1 Healthy
ℹ tests 15
ℹ pass 15
ℹ fail 0
✔ completed departures get one payout record and missing rates stay held (7.02925ms)
ℹ tests 7
ℹ pass 7
ℹ fail 0
```

## Migration 003 follow-up

The service now defaults to the actual columns from OpenCode migrations
001 through 003. The test adapter is no longer needed for that layout.
Booking and ticket modification timestamps still need platform columns.
Ran bash integration.sh --image again after the migration and guard changes.

```text
Successfully built 22c4ef55cf06
Container booking-test-5d6b05168e00-booking-1 Healthy
ℹ tests 15
ℹ pass 15
ℹ fail 0
ℹ tests 8
ℹ pass 8
ℹ fail 0
```
