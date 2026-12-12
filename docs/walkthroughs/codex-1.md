# Codex step 1 — booking components (partial)

The objective is a durable booking saga with single-use tickets. The owner
approved v2 in CR-009. The service lives in `services/booking-service`.
The Dockerfile, package and compiler/lint config support the NestJS entry point
in src/main.ts. api.ts, checkin.ts and ticket.ts implement ticket routes,
transactional check-in SQL and signed passes. seats.ts, payment.ts and replay.ts
provide reservation, compensation, payment and retry components. Tests are in
booking.test.ts. See docs/task-list.md and docs/contract-requests.md.

## Verification from services/booking-service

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

## Pending

OpenCode owns schema and seed. After CR-009 persistence support lands, wire
the booking, payment, refund and reschedule transactions, durable failure
recording, outbox writes and payout processing. Run the 50-request test
through booking creation, compare both stores, and test concurrent check-in,
rollback, payment replay and rescheduling against Postgres before step 2.
