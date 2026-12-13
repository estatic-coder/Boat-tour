# System Architecture — Local Sightseeing, Boat Tour & Guide Booking Platform

## 1. High-Level Overview

The platform follows a federated micro-frontend + Backend-for-Frontend (BFF) + domain-service architecture built in TypeScript (`pnpm` workspaces), backed by polyglot persistence (PostgreSQL, MongoDB, Redis) and event streaming (Redpanda via a transactional outbox).

### Architectural Layers
1. **Presentation Layer (React + Vite + Tailwind + Vite Module Federation)**:
   - `web-shell`: Host shell providing navigation, JWT session handling, notifications drawer, travel-booking theme, Admin Weather Ops, Legacy Import view, and the admin-only **Demo Control Panel**.
   - `mfe-tour-search`: Tour discovery, same-day & language filtering (`en`, `ml`, `hi`, `fr`), tour detail, idempotent checkout, HMAC QR pass, and one-tap reschedule/refund.
   - `mfe-live-pickup`: Leaflet + OpenStreetMap live tracking with SSE updates, 3-state pickup lifecycle (`Not started` / `En route` / `Arrived`), distinct markers for pickup point vs. last reported bus/guide location vs. confirmed arrival, and an offline/tile-error fallback pickup view.
   - `mfe-guide-checkin`: Guide manifest, single-use QR ticket scanner/verifier, and arrival confirmation.
2. **Edge / BFF Layer (`apps/bff` — NestJS)**:
   - Terminates client HTTP & SSE/WebSocket connections.
   - Enforces JWT authentication, server-side RBAC (`Tourist`, `Guide`, `Admin`), input validation (`zod`/`class-validator`), rate limiting, and CORS.
   - Aggregates views (e.g., tour detail + Mongo photos/reviews + Redis seat count) and streams real-time events (`pickup.location.updated`, `tour.status.changed`, `departure.cancelled`, `guide.arrived`, admin alerts) over SSE.
3. **Domain Services (NestJS)**:
   - `catalog-booking`: Tours, departures, atomic Redis Lua seat decrement with compensation, idempotent mock payments, HMAC-SHA256 QR ticket issuance, transactional outbox writer + Redpanda publisher, and one-tap reschedule/refund execution.
   - `tracking-ops`: Configurable Kerala GPS route simulator (3 s interval), GPS ingest to MongoDB + Redis hot cache, guide QR check-in (replay-protected), 30-minute missing-guide alert scheduler (with accelerated demo clock), and audit log.
   - `weather-ai`: Weather fetcher (Open-Meteo + marine endpoint with deterministic fixtures fallback), deterministic per-tour-type risk engine, tool-using Gemini agent (or labelled `SIMULATION` agent when no API key is configured), full AI decision audit persistence.
   - `legacy-sync`: Polls/ingests CSVs from the mock on-prem Java booking office, deduplicates files by SHA-256 checksum, validates/maps rows, performs idempotent upserts on `external_ref`, records failures in `legacy_dead_letters`, and exports updated manifests back to CSV.
4. **Legacy On-Prem System (`services/legacy-java-office`)**:
   - Lightweight standalone Java service representing the legacy local booking office, reading/writing CSV batches in a shared volume/endpoint.

## 2. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Browser / Mobile Web (React + Vite + Tailwind)"]
        Shell["web-shell (Host + Admin Ops + Demo Panel)"]
        MFE1["mfe-tour-search (MFE)"]
        MFE2["mfe-live-pickup (MFE + Leaflet)"]
        MFE3["mfe-guide-checkin (MFE)"]
        Shell --> MFE1
        Shell --> MFE2
        Shell --> MFE3
    end

    BFF["NestJS BFF\n(JWT, RBAC, Rate Limit, Validation, SSE)"]
    Clients -->|HTTPS / SSE| BFF

    subgraph Services["Domain Services (NestJS)"]
        CB["catalog-booking\n(Seats, Payments, QR, Outbox)"]
        TO["tracking-ops\n(GPS Sim, Check-In, Alerts, Audit)"]
        WAI["weather-ai\n(Risk Engine + Gemini/Sim Agent)"]
        LS["legacy-sync\n(CSV Poll, Dedupe, DLQ, Export)"]
    end

    BFF --> CB
    BFF --> TO
    BFF --> WAI
    BFF --> LS

    subgraph Data["Polyglot Persistence & Streaming"]
        PG[("PostgreSQL\nBookings, Departures, Payments,\nRefunds, Tickets, Outbox, Audit")]
        MG[("MongoDB\nPhotos, Reviews, GPS Logs,\nMock Notification Sink")]
        RD[("Redis\nAtomic Lua Seats, Catalog Cache,\nLatest Pickup, Demo Clock")]
        RP[["Redpanda (Kafka)\nDomain Event Bus"]]
    end

    CB --> PG
    CB --> RD
    CB -->|Outbox Relay| RP
    TO --> PG
    TO --> MG
    TO --> RD
    TO --> RP
    WAI --> PG
    WAI --> RP
    LS --> PG

    RP -->|Idempotent Consumers| BFF
    RP -->|Idempotent Consumers| TO
    RP -->|Idempotent Consumers| WAI

    subgraph External["External / Legacy"]
        OM["Open-Meteo Forecast & Marine API\n(Fallback: Deterministic Fixtures)"]
        GEM["Gemini API\n(Fallback: Labelled SIMULATION)"]
        JAVA["On-Prem Java Booking Office\n(CSV Export / Import)"]
    end

    WAI --> OM
    WAI --> GEM
    LS <-->|Shared CSV Volume / Checksum| JAVA
```

## 3. Legacy Integration Diagram (Required Deliverable)

```mermaid
flowchart LR
    subgraph OnPrem["On-Prem Local Booking Office (Legacy)"]
        JApp["Java Booking Office App\n(JDK / Legacy Ledger)"]
        OutDir["/legacy-io/outbox/*.csv\n(Walk-in & Phone Bookings)"]
        InDir["/legacy-io/inbox/*.csv\n(Reconciled Manifests)"]
        JApp -->|Batch Export| OutDir
        InDir -->|Daily Import| JApp
    end

    subgraph Sync["legacy-sync Service (NestJS)"]
        Poller["Directory / Endpoint Poller"]
        Hash["SHA-256 File Checksum Guard\n(legacy_import_files)"]
        Validator["Schema & Business Validator\n(Row Parser + Mapping)"]
        Upsert["Idempotent Upsert Engine\n(Key: external_ref)"]
        DLQ["Dead-Letter Recorder\n(legacy_dead_letters)"]
        Exporter["Manifest CSV Exporter"]
    end

    subgraph Core["Cloud / Platform Core"]
        PG[("PostgreSQL\nbookings, departures,\nlegacy_import_files, legacy_dead_letters")]
        RD[("Redis\nSeat Counter Sync")]
        RP[["Redpanda\nseat.booked / booking.confirmed"]]
        UI["Admin Legacy Import View"]
    end

    OutDir --> Poller --> Hash
    Hash -->|Duplicate Checksum| Skip["Skip & Log"]
    Hash -->|New File| Validator
    Validator -->|Invalid Row| DLQ --> PG
    Validator -->|Valid Row| Upsert --> PG
    Upsert --> RD
    Upsert --> RP
    PG --> Exporter --> InDir
    PG --> UI
```

## 4. Weather AI Agent Tool-Interaction Flow

```mermaid
sequenceDiagram
    autonumber
    participant Admin as Admin / Weather Trigger
    participant WAI as weather-ai Service
    participant OM as Open-Meteo / Fixtures
    participant Risk as Deterministic Risk Engine
    participant LLM as Gemini Agent (or SIMULATION)
    participant PG as PostgreSQL
    participant RP as Redpanda
    participant User as Tourist (UI)

    Admin->>WAI: Evaluate departureId (or inject rain scenario)
    WAI->>LLM: Start assessment for departureId
    LLM->>WAI: tool: get_weather_forecast(location, time)
    WAI->>OM: Fetch forecast (marine for boats) / fallback fixtures
    OM-->>WAI: Rain mm/h, wind kt, wave m, thunder code
    WAI-->>LLM: Forecast measurements
    LLM->>WAI: tool: get_departure_risk(departureId)
    WAI->>Risk: Evaluate against per-tour-type thresholds
    Risk-->>WAI: riskScore, level, breachedThresholds[], policyAutoCancel
    WAI-->>LLM: Deterministic risk assessment
    alt Policy permits & hard threshold breached
        LLM->>WAI: tool: cancel_departure(departureId, reason)
        WAI->>PG: Idempotent cancel + persist AI decision (executed)
        WAI->>RP: Emit departure.cancelled & tour.status.changed
    else Soft risk or low confidence
        LLM-->>WAI: Structured recommendation (recommend-only)
        WAI->>PG: Persist AI decision (recommended, awaiting admin)
        WAI->>RP: Emit admin alert
    end
    RP-->>User: Push cancellation notice + one-tap options
    User->>WAI: Explicit choice: Rebook altId OR Refund
    WAI->>WAI: tool: find_alternative_departures(bookingId)
    WAI->>WAI: tool: rebook_or_refund(bookingId, choice)
    WAI->>PG: Execute chosen action (idempotent) + emit events
```

## 5. Booking & QR Issuance Sequence

```mermaid
sequenceDiagram
    autonumber
    participant T as Tourist (mfe-tour-search)
    participant BFF as NestJS BFF
    participant CB as catalog-booking
    participant RD as Redis (Lua)
    participant PG as PostgreSQL

    T->>BFF: POST /api/v1/bookings (Idempotency-Key, departureId, seats)
    BFF->>CB: Forward authenticated request (Tourist JWT)
    CB->>PG: Check idempotency_key (return cached if replay)
    CB->>RD: EVAL seat_decrement.lua (departureId, seats)
    alt Insufficient seats
        RD-->>CB: -1 (SOLD_OUT)
        CB-->>BFF: 409 Conflict (No seats left)
    else Seats reserved
        RD-->>CB: Remaining seat count
        CB->>PG: Tx: Insert booking (PENDING), mock payment (CAPTURED/FAILED)
        alt Payment failed / DB error
            CB->>RD: EVAL seat_compensate.lua (+seats)
            CB-->>BFF: 402/500 Error (Seats restored)
        else Payment succeeded
            CB->>CB: Sign HMAC QR payload (ticketId, depId, exp, nonce, sig)
            CB->>PG: Tx: Mark booking CONFIRMED, insert ticket, insert outbox (seat.booked, booking.confirmed)
            CB-->>BFF: 201 Created (booking + QR token)
            BFF-->>T: Show prominent QR Ticket pass
        end
    end
```

## 6. Event Delivery Semantics
- **Primary (P0)**: Transactional Outbox table (`outbox_events`) written inside the same PostgreSQL transaction as domain state changes (`bookings`, `departures`, `checkins`). A background publisher polls unpublished rows (`SKIP LOCKED`) and publishes to Redpanda, marking `published_at`.
- **Idempotent Consumers**: Every consumer records `event_id` in `processed_events` inside its transaction before applying side effects.
- **Optional P2 (CDC)**: A separate `docker-compose.yml` `--profile cdc` with Debezium Postgres Connector capturing `departures` and `bookings`. Never conflated with the outbox.

## 7. V2 Innovation Layer (Stage 0b contracts — pending `contracts-v2` tag)

Contracts live in `packages/contracts/` (proposal until tagged); the running
v1/v1.1 system is unchanged until approval. Feature mapping:

| Feature | Contract surface | Trust/privacy invariant |
|---|---|---|
| F1 Tour Health Score | `GET /departures/{id}/health` (score/level/factors/48h outlook, `LIVE\|FIXTURE`) | Display-only; score never books/cancels alone; thresholds stay deterministic |
| F2 Weather Guard | `POST|PUT /bookings/{id}/weather-guard` | Preference pre-selection only; execution needs explicit confirm tap at disruption |
| F3 Decision Receipt | `GET /decisions/{id}/receipt`, `GET /decisions/verify-chain`; `prev_hash/hash` on `agent_decisions` | Hash = SHA-256(prev + canonical row); recommended vs executed always visible; tamper-evident, recomputed at read |
| F4 Pickup assistant | on-device only (Track A) | Location never sent to server; no endpoint/table |
| F5 AI Concierge | `POST /concierge/query` (tools: `search_tours`, `get_health_score`) | Read-only tools; cannot book/cancel/move; `GEMINI\|SIMULATION` labelled |
| F6 Waitlist + Recovery | `/waitlist*`, `GET /admin/recovery-metrics` | Offers expire; accept via idempotent booking flow; seeded numbers labelled seeded |
| F7 Guide replacement | `/admin/departures/{id}/guide-replacements*` | Recommendation never auto-assigns; admin approve only |
| F8 Offline check-in | `/guide/offline-bundle`, `/guide/checkins/sync`, `/tickets/public-key`; Ed25519 QR v2 | Private key server-side env only; devices verify offline + server re-verifies on sync; single-use preserved |
| F9 Share pickup link | `POST /bookings/{id}/share-link`, `GET /share/{token}` | Hashed token storage, expiring (410), read-only, zero PII |

New events: `departure.health.changed`, `waitlist.offer.created`,
`waitlist.offer.accepted`, `guide.replacement.recommended`,
`guide.replacement.approved`, `checkin.synced` — all additive on the
existing envelope (proposal) / v1-style payloads (canonical, at tag time).
Cut order if time runs short: **F9 → F5 → F7 → F8 → F6** (then P1), never P0.

## 8. V2.1 Boat Journey + Arrival Calls (Stage 0c contracts — pending `contracts-v2.1` tag)

- **F10**: boat follows a GeoJSON `LineString` route (`routes`/`route_stops`),
  progress = distance-along-route %; phases BOARDING→CRUISING→APPROACHING→
  ARRIVED→COMPLETED (`trip_progress` + `trip.phase.changed` events); marker
  bearing + wake trail with interpolation between 3s GPS points;
  `prefers-reduced-motion` switches to progress bar + jumps. Trip snapshot
  also rides the existing pickup SSE (`trip.phase.changed`,
  `boat.approaching`).
- **F11**: dual trigger (ETA ≤5m OR distance ≤500m, config schema) starts
  **one** campaign per (departure, stop) — DB unique constraint; calls only
  `voice_call_consent=true` holders in their preferred language via
  pre-approved templates; DTMF 1/2 responses reconciled by signed webhooks;
  retries ≤2 then SMS/push fallback; concurrency + per-campaign/daily caps;
  provider interface defaults **MOCK** (labelled SIMULATION); LIVE gated by
  `VOICE_LIVE_ENABLED` + allowlist. Phones encrypted at rest, masked
  (`+91*****1234`) in every read path, deleted trip+30d.
- Cut order if short: F11 LIVE provider (keep MOCK) → retries → DTMF →
  wake effects. Never cut route-following or the mock campaign.
