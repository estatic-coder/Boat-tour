# Ops Jobs

## Missing-guide alert job — placement decision (Stage 1 item 8, CR-007)

**Decision: keep the job in `services/tracking-ops`** (not a new
`/services/ops-alerts` service, not a standalone `/infra/jobs` process).

Why: `tracking-ops` already owns departures' pickup/guide state, the
`admin_alerts` table writes, and the audit log. A second process would
duplicate the virtual-clock query and risk divergent alert semantics
(double-alerting is prevented there by the `missing_guide_alerted` flag,
checked and set inside the scan).

Verified behaviour in `services/tracking-ops/src/tracking-ops.service.ts`
(`scanMissingGuides`, timer every 5 s — stricter than the prompt's
"every minute"):

- Finds departures starting within 30 minutes (virtual demo clock applied)
  with `guide_arrived_at IS NULL` and `missing_guide_alerted = FALSE`.
- Emits exactly one `admin_alerts` row (`MISSING_GUIDE_30M`, CRITICAL) plus
  an audit-log entry per departure, then sets `missing_guide_alerted = TRUE`
  (idempotent — re-runs never re-alert the same departure).
- Accelerated demo time: `POST /admin/demo/trigger` with
  `ADVANCE_CLOCK_MISSING_GUIDE` advances the virtual clock and re-runs the
  scan immediately (also exposed as the prompt-shaped
  `POST /api/v1/demo/advance-time` in the Stage 0 proposal).
- Webhook: none configured by default. Alerts persist to Postgres and
  surface in Admin Ops + SSE. A configurable webhook can be added at the
  single `scanMissingGuides` chokepoint without changing semantics.

Extract to `/services/ops-alerts` only if tracking-ops is split up later;
record that decision as a new CR at that time.
