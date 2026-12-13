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

13. **Slide 13 (V2 Appendix) — Innovation: F1–F9** *(one screenshot/visual per feature where built; status honest)*:
    - F1 Tour Health Score + 48h outlook — deterministic engine; contract + fixtures (GO/WATCH/AT_RISK)
    - F2 Weather Guard — pre-chosen fallback, confirm tap still required (contract + seeded prefs)
    - F3 Decision Receipt — hash-chained audit, verified chain of 5 seeded decisions (screenshot: walkthrough in `decision-receipt.md`)
    - F4 “Can I make it?” — on-device pickup assistant, zero location upload (screenshot: `mfe-live-pickup.png`)
    - F5 AI Concierge — read-only tools only, `GEMINI|SIMULATION` labelled (contract + fixtures)
    - F6 Smart Waitlist + Recovery Dashboard — seeded sold-out departure + offer (numbers next slide, labelled seeded)
    - F7 Guide replacement — recommendation + admin approve (seeded: ml/en + fr/en candidates)
    - F8 Offline check-in — Ed25519 QR (ADR-010), queued sync (contract + mixed-batch fixture)
    - F9 Share pickup link — expiring, hashed token, zero PII (contract + fixtures incl. expired 410)
14. **Slide 14 (V2 Appendix) — Impact (SEEDED DEMO DATA — not real revenue)**: Recovery Dashboard seeded numbers: **81.5% retained revenue, 14 seats refilled, ₹22,400 refunds avoided** vs ₹3,700 issued across 2 seeded cancellations (`admin.recovery-metrics.json` fixture). Full Q&A prep: `docs/submission/qa-prep.md`.
15. **Slide 15 (V2.1 Appendix) — Boat Journey + Arrival Call Blast (F10/F11)**: GeoJSON waterway route with phase stepper (BOARDING→COMPLETED) and fading wake; geofence/ETA dual trigger starts one idempotent voice campaign per stop — consent-gated, quiet-hours aware, MOCK-labelled dialler with DTMF 1/2 responses reconciled by signed webhooks (sequence diagram in `arrival-call-sequence.md`).
