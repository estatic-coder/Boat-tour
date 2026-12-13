# Contracts v1.1 Proposal (CR-002 follow-up) — NOT approved, do not implement yet

Status: **IMPLEMENTED 2026-12-12** (additive v1.1, live-verified; tag `contracts-v1.1`) — originally proposed 2026-12-12. Canonical today is
`contracts-v1` (`docs/contracts/*` + `packages/shared-types`, tagged).
This doc proposes the smallest v1.1 delta: add the 4 missing event types to
the **existing** v1 envelope. No envelope change, no removals.

## 1. Add event types to existing envelope

Existing envelope (v1): `{ eventId, eventType, schemaVersion: "1.0",
occurredAt, producer, correlationId, aggregateId, payload }`.
Add to `DomainEventType` union + `events.schema.json` enum:

| New type | Producer (proposed) | Payload (proposed, mirrors `packages/contracts` proposal) |
|---|---|---|
| `booking.cancelled` | catalog-booking | `{ bookingId, departureId, reason, refundInr }` |
| `ticket.checked_in` | tracking-ops | `{ ticketId, departureId, bookingId, guideId, checkedInAt }` |
| `alert.missing_guide` | tracking-ops | `{ departureId, tourTitle, startsAt, alertedAt }` |
| `weather.decision.recorded` | weather-ai | `{ decisionId, departureId, agentMode, decisionAction, riskScore, recommendedAction }` |

Payload field details: see `packages/contracts/events.schema.json`
(`BookingCancelledPayload`, `TicketCheckedInPayload`,
`AlertMissingGuidePayload`, `WeatherDecisionRecordedPayload`).

## 2. Emission points (where producers already have the data)

- `booking.cancelled`: catalog-booking rebook-or-refund + admin cancel paths
  (next to existing `seat.booked`/`booking.confirmed` outbox writes).
- `ticket.checked_in`: tracking-ops check-in success branch (already writes
  `checkins` row + audit; add outbox event in same transaction pattern).
- `alert.missing_guide`: `scanMissingGuides` when inserting `admin_alerts`
  (idempotent flag already guarantees once-per-departure).
- `weather.decision.recorded`: weather-ai decision persistence (covers
  RECOMMENDED/EXECUTED/OVERRIDDEN once `decisionAction` lands with it);
  also emit on admin override/approve transitions.

## 3. Consumers / compatibility

- Existing consumers ignore unknown `eventType` values by design
  (`processed_events` keyed by `eventId`) — additive, no breakage.
- SSE: BFF already fans out domain events; adding types needs only allowlist
  additions in the streamer (frontend lane review).
- Versioning: keep `schemaVersion: "1.0"` (additive). Tag `contracts-v1.1`
  after merge; update fixtures in `packages/contracts/fixtures/` +
  `docs/contracts/events.schema.json` examples in the same PR.

## 4. Explicitly NOT in v1.1 (deferred to v2 proposal)

Prompt-envelope migration (`{id,type,version,key,…}`), role/enum casing
changes, service-split/ports, endpoint aliases (`/stream`, split demo
endpoints). Those remain CR-001/003/004 "ratify existing" + future v2 via
`packages/contracts/` if the owner approves.

## 5. Approval checklist

- [ ] Owner approves payload shapes above (or amends)
- [ ] Backend lane: emit 4 types (owning services)
- [ ] Contracts lane: extend schema/TS union + fixtures, tag `contracts-v1.1`
- [ ] Frontend lane: SSE allowlist review (no UI change required)
