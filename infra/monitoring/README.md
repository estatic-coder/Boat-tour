# Monitoring — metric emitter spec for service owners

Status: Prometheus + Grafana run live (`--profile monitoring`), dashboard
provisioned. **legacy-sync emits real metrics today**; the booking-domain
panels show no-data until the owning services expose theirs. This file is
the handoff spec (platform lane) for Codex/backend owners — no service code
was changed by platform beyond legacy-sync.

## Already wired

| Job (`prometheus.yml`) | Endpoint | State |
|---|---|---|
| `legacy-sync` | `/internal/metrics` (DB-derived gauges) | ✅ live: `excursions_legacy_import_files`, `excursions_legacy_rows_imported`, `excursions_legacy_dead_letters`, `excursions_service_up` |
| `bff`, `catalog-booking`, `tracking-ops`, `weather-ai` | default `/metrics` | ⏳ targets `down` (no endpoint yet) |

Reference implementation: `services/legacy-sync/src/legacy-sync.service.ts`
(`metricsText()` — plain-text exposition computed from DB on scrape, no
client library) + controller `@Get('metrics')` under the `internal` prefix.

## Required emitters (dashboard queries in `grafana/dashboards/excursions-overview.json`)

| Metric | Type | Suggested instrumentation point |
|---|---|---|
| `excursions_bookings_total{outcome}` | counter | catalog-booking `createBooking` (`catalog-booking.service.ts`) — increment `confirmed` on success, `error` on payment/seat failure, `rebooked`/`refunded` in rebook-or-refund |
| `excursions_cancellations_total` | counter | catalog-booking/weather-ai departure-cancel paths |
| `excursions_seats_available` | gauge | catalog-booking: DB `sum(seats_remaining)` on scrape (legacy-sync pattern) or Redis scan |
| `excursions_redis_hit_total` / `excursions_redis_miss_total` | counters | catalog-booking tour-cache read-through |
| `excursions_gps_updates_total` | counter | tracking-ops `tickSimulators` (per emitted point) |
| `excursions_guide_checkins_total` | counter | tracking-ops check-in success branches (`checkins` inserts) |
| `excursions_weather_decisions_total{mode,action}` | counter | weather-ai `evaluateDeparture` (optional panel future-use) |
| `kafka_consumergroup_lag` | gauge | Connect/JMX exporter deployment pending (panel intentionally no-data until then — accepted decision 2026-12-12, not faked). Redis hit/miss counters shipped in catalog-booking (in-memory, restart-reset) |
| `excursions_recovery_retained_revenue_pct` | gauge | F6 shipped: catalog-booking recovery-metrics path (DB snapshots; retained % 0–100) — scrape via catalog /internal/metrics extension pending |
| `excursions_recovery_seats_refilled_total` | gauge | F6: seats refilled via waitlist/rebook (DB snapshot) |
| `excursions_departure_health_by_level{level}` | gauge | F1: count of departures per GO/WATCH/AT_RISK level, computed by health endpoint batch |
| `excursions_waitlist_offers_total{outcome}` | counter | F6: outcomes `created`/`accepted`/`declined`/`expired` |

## Acceptance

1. `curl localhost:<port>/internal/metrics` (or `/metrics`) returns 200 text.
2. `prometheus.yml`: set `metrics_path` per job if not `/metrics`.
3. `curl 'localhost:9090/api/v1/query?query=excursions_bookings_total'` returns series.
4. Grafana "Excursions Overview" panels populate (bookings/min, seats, redis
   hit rate, cancellations, rebooking rate, booking errors, GPS updates,
   guide check-ins).
