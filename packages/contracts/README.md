# @excursions/contracts — Stage 0 PROPOSAL (pending approval)

Canonical contract proposal per the prompt shared block. **Not yet `contracts-v1`** —
do not tag until the owner approves and reconciles the divergences in
`docs/contract-requests.md` (CR-001…CR-008) against the existing implementation
contracts in `docs/contracts/` + `packages/shared-types/`.

| File | Contents |
|---|---|
| `openapi.yaml` | Every BFF endpoint under `/api/v1`: auth (`login`, `me`), tours (filters `date`/`language`/`category`/`availability`/`sameDay`), departures, bookings (`Idempotency-Key`, list/get/reschedule/refund), tickets (get/verify/check-in), guide (departures/manifest/arrived/ready), admin (weather decisions list/detail/override/approve, alerts, audit log, legacy imports), notifications, demo control (`reset`, `inject-weather`, `advance-time`, `trigger-missing-guide`, `import-legacy`, `start-gps`), SSE `GET /stream?departureId=...` (JWT required). Error envelope `{ error: { code, message, details? } }`. |
| `events.schema.json` | Envelope `{ id, type, version, key, occurredAt, payload }` + payload schemas for all 10 event types. |
| `risk-thresholds.schema.json` | Per-tour-type (`boat`/`hike`/`city_walk`) hard-cancel + monitor thresholds and auto-cancel policy. |
| `agent-decision.schema.json` | Persisted agent decision incl. `agentMode` (GEMINI\|SIMULATION), `decisionAction` (RECOMMENDED\|EXECUTED\|OVERRIDDEN), tool calls, forecast snapshot. |
| `data-model.md` | 17 Postgres tables, Mongo collections (TTL), Redis keys, Mermaid ER, cache invalidation rules. |
| `src/index.ts` | Generated-style TS types mirroring the above (strict, no `any`). |
| `fixtures/` | Mock BFF JSON responses for every endpoint (frontend can build without a backend). Demo data only — no secrets. |
| `scripts/validate.mjs` | Stdlib-only validator: `node scripts/validate.mjs` (or `pnpm --filter @excursions/contracts validate` after `pnpm install`). |

Enums (prompt block): `DepartureStatus = SCHEDULED|AT_RISK|CANCELLED|DEPARTED|COMPLETED`;
`BookingStatus = PENDING|CONFIRMED|CHECKED_IN|CANCELLED|RESCHEDULED|REFUNDED`;
`GuideStatus = NOT_STARTED|EN_ROUTE|ARRIVED`; `AgentMode = GEMINI|SIMULATION`;
`DecisionAction = RECOMMENDED|EXECUTED|OVERRIDDEN`; roles `tourist|guide|admin`.

**Stage 0b v2 additions (2.0.0-proposal.0, pending approval — do not tag until owner approves):**
OpenAPI F1–F9 paths (departure health, weather-guard, decision receipt/verify-chain, concierge, waitlist+recovery, guide replacements, offline bundle + check-in sync + public key, share links); 6 new event schemas (16 total); data-model §5 (hash chain, 6 tables, Ed25519); fixtures incl. computed hash chain (verified + tampered), expired share (410), mixed sync batch (accepted/invalid/duplicate). F4 is on-device only (no endpoint).
