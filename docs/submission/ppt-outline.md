# 12-Slide Hackathon Pitch Outline — Kerala Excursions (Project #07)

1. **Slide 1 — Title**: *Kerala Excursions: Reliable Local Tours, Live Pickup & Weather-Resilient Rebooking* (Project #07, Team / GitHub / Live Demo).
2. **Slide 2 — The Problem**: Tourists booking boat trips, hikes, and city walks face unclear pickup jetties, sudden monsoon cancellations, and last-minute seat uncertainty.
3. **Slide 3 — Traveller & Operator Pain Points**: Missed boats at unmarked stops; manual WhatsApp/CSV chaos at local booking offices; unmonitored weather hazards; no-show guides discovered too late.
4. **Slide 4 — Our Solution**: One unified mobile-first platform: verified local tours, instant HMAC QR passes, live SSE pickup map, tool-using Weather AI with 1-tap swap, and legacy Java CSV sync.
5. **Slide 5 — System Architecture**: Federated React/Vite MFEs → NestJS BFF (JWT/RBAC/SSE) → 4 NestJS domain services → Postgres (ACID + Outbox), MongoDB (GPS/reviews/photos), Redis (Lua seats/cache), Redpanda (events).
6. **Slide 6 — MFE & Backend Design**: Clean separation across `mfe-tour-search`, `mfe-live-pickup`, `mfe-guide-checkin`, and `web-shell` consuming frozen OpenAPI & JSON Schema contracts.
7. **Slide 7 — Agentic Weather AI Flow**: Open-Meteo (forecast + marine) → deterministic per-tour-type risk engine → Gemini / labelled `SIMULATION` tool loop → policy-gated auto-cancel or recommend-only → explicit 1-tap tourist rebook/refund.
8. **Slide 8 — Live Pickup & HMAC QR Security**: 3 s GPS breadcrumbs via SSE to Leaflet (with tile-error fallback); compact zero-PII HMAC-SHA256 QR payload with single-use check-in replay protection.
9. **Slide 9 — Legacy On-Prem Integration**: Real Java booking office CSV batching → `legacy-sync` SHA-256 checksum deduplication → idempotent `external_ref` upsert → dead-letter queue + reconciled manifest export.
10. **Slide 10 — Security & Reliability**: Server-side RBAC, Redis Lua atomic seat decrement + payment compensation, transactional outbox + `processed_events` idempotency, offline graceful fallbacks.
11. **Slide 11 — Live Demo & Verification Results**: 3-minute end-to-end walkthrough + deterministic test suite results (final-seat concurrency, QR replay, weather risk, CSV DLQ, RBAC).
12. **Slide 12 — Conclusion & Future Scope**: Immediate deployment via Docker Compose; roadmap adds P2 Debezium CDC profile, Prometheus/Grafana dashboards, and live UPI/SMS gateways.
