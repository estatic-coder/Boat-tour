# Technical Decisions (ADRs)

## ADR-001: Project Isolation Inside `/home/zeraphynx/Projects/excursions-platform`
- **Context**: `/home/zeraphynx/Projects` is a parent directory housing multiple unrelated projects and an unrelated `.git` remote (`Amazon_ML_Challenge.git`).
- **Decision**: Place all Project #07 files inside `/home/zeraphynx/Projects/excursions-platform/` with its own git repository (initialized on approval).
- **Consequences**: Prevents accidental commits to unrelated repos and keeps `AGENTS.md`, `docker-compose.yml`, and `docs/` self-contained.

## ADR-002: Vite Module Federation (`@originjs/vite-plugin-federation`) for MFEs
- **Context**: Brief specifies splitting the frontend into Tour Search MFE, Live Pickup Map MFE, and Guide Check-In MFE behind a BFF, using React + Vite + Tailwind.
- **Decision**: Use `web-shell` as the host app loading three remote Vite MFEs (`mfe-tour-search`, `mfe-live-pickup`, `mfe-guide-checkin`) sharing React/React-DOM singletons and a common `packages/ui-kit` Tailwind component library.
- **Trade-offs**: MFEs add build/CORS wiring overhead versus a single SPA, so contracts and ports (`5173` shell, `5174` search, `5175` pickup, `5176` checkin) are fixed early in Slice 0. In Docker/prod preview, remotes are served as built static `remoteEntry.js` bundles for deterministic reliability during the 3-minute demo.

## ADR-003: NestJS BFF + Modular Domain Services
- **Context**: Stack requires NestJS services and a BFF separating frontend aggregation/auth from domain ownership.
- **Decision**: Run `apps/bff` (port `3000`) plus four focused NestJS services (`catalog-booking:3001`, `tracking-ops:3002`, `weather-ai:3003`, `legacy-sync:3004`). Services share DTOs via `packages/shared-types`.
- **Rationale**: Clear ownership boundaries per workstream while keeping memory footprint manageable under Docker Compose (4 small Node processes vs. 10+ microservices).

## ADR-004: Polyglot Data Ownership (Postgres + MongoDB + Redis + Redpanda)
- **Postgres**: ACID ledger for `users`, `tours`, `departures`, `bookings`, `payments`, `refunds`, `tickets`, `checkins`, `ai_decisions`, `admin_alerts`, `audit_logs`, `outbox_events`, `processed_events`, `legacy_import_files`, `legacy_dead_letters`.
- **MongoDB**: Append/document workloads (`tour_photos`, `reviews`, `gps_logs`, `notifications_log`).
- **Redis**: Atomic seat availability (`seats:dep:{id}`), catalog read-through cache (TTL 60s, invalidated on tour/booking change), latest GPS position (`pickup:latest:{depId}`), rate-limiting, demo clock offset.
- **Redpanda**: Lightweight Kafka-compatible broker without ZooKeeper/JVM bloat, ideal for local Docker Compose.

## ADR-005: Atomic Redis Lua Seat Decrement with Compensation
- **Context**: Concurrent bookings on final seats must never oversell.
- **Decision**: Execute an atomic Redis Lua script (`GET` → check `>= qty` → `DECRBY qty`) before creating the Postgres booking + payment, paired with a compensation Lua `INCRBY` if payment/DB commit fails, and a Postgres `CHECK (seats_remaining >= 0)` constraint as a second line of defense.
- **Rationale**: Satisfies both high-concurrency Redis seat gating and relational durability.

## ADR-006: Transactional Outbox First; Debezium CDC as P2 Profile
- **Context**: Event streaming + CDC on tour status and seat bookings is in the brief, while the prompt explicitly mandates outbox first and Debezium CDC only as P2.
- **Decision**: Implement `outbox_events` in Postgres + polling relay to Redpanda in Slice 1. Label it accurately as **Transactional Outbox** everywhere. Defer Debezium Connect to a P2 `--profile cdc` Compose profile.

## ADR-007: HMAC-SHA256 Compact QR Payload + Single-Use Check-In
- **Context**: QR tickets must work fast at boat/bus boarding without exposing PII or payment data, and must resist tampering and replay.
- **Decision**: Encode compact JSON/Base64URL `{ t: ticketId, d: departureId, exp, n: nonce, s: hmacSha256 }` (no name, email, phone, or card info). Server verifies HMAC, expiry, departure match, and `tickets.status === 'ACTIVE'`, atomically transitioning to `USED` inside a Postgres transaction with row lock (`FOR UPDATE`).

## ADR-008: Deterministic Risk Engine + Tool-Using Gemini Agent with `SIMULATION` Mode
- **Context**: `GEMINI_API_KEY` is currently absent in the environment, and AI decisions must be safe, auditable, and never hallucinate sensor readings or auto-rebook customers.
- **Decision**:
  1. Weather data comes from Open-Meteo (forecast + marine API) with deterministic Kerala fixtures fallback.
  2. Risk scoring is 100% deterministic in TypeScript using per-tour-type threshold config (`boat`, `hike`, `city_walk`).
  3. The Gemini agent (via `@google/genai` for `AIza...` keys, or OpenRouter OpenAI-compatible tool-calling at `https://openrouter.ai/api/v1/chat/completions` for `sk-or-v1-...` keys, with model from `GEMINI_MODEL` env var) calls the 5 strict Zod-validated tools. When no key is configured or the provider is unreachable, a deterministic scripted agent executes through the exact same tool interface and persists `mode: "SIMULATION"`, visibly badged `SIMULATION` in UI and logs.
  4. Hard threshold breach + `policyAutoCancel=true` → autonomous `cancel_departure`; otherwise recommend-only for Admin approval. Customer rebook/refund executes strictly upon explicit customer click.

## ADR-009: Real Java Legacy Office Simulator + CSV Sync
- **Context**: Brief requires a legacy-system integration diagram (on-prem Java booking office, CSV exports) and Slice 5 implements it. JDK (`java`/`javac`) is available locally.
- **Decision**: Build a minimal Java console/HTTP app (`services/legacy-java-office`) producing realistic Kerala booking office CSV exports and ingesting reconciled manifest CSVs, paired with `services/legacy-sync` (SHA-256 checksum deduplication, row validation, `external_ref` idempotent upsert, dead-letter table).

## ADR-010: Ed25519 QR Signatures for Offline Guide Check-In (V2, supersedes HMAC for v2 tickets)
- **Context**: V1 QR tickets use HMAC-SHA256 (ADR-007) — verification requires the shared secret on every verifying device. F8 requires guides to verify tickets fully offline (harbour/river areas with no connectivity), which a shared-secret scheme cannot do safely (distributing the HMAC secret to guide devices makes forgery trivial).
- **Decision**: v2 tickets are signed with **Ed25519** (private key server-side only, env `QR_ED25519_PRIVATE_KEY_PEM`, issuing service only). Public key (SPKI PEM) is distributed via the offline bundle / public-key endpoint; guide devices verify offline. Payload stays PII-free `{v,t,d,exp,n,kid,sig}`; `kid` enables rotation (dual-key accept window). Server re-verifies signature + enforces single-use transactionally on sync. V1 HMAC tickets remain verifiable until expiry during transition.
- **Consequences**: Offline verification without secret distribution; per-key revocation/rotation path; slightly larger QR payload (64-byte signature)still scannable at boarding distances. Cost: key management (env custody, rotation runbook) — documented in `packages/contracts/data-model.md` §5.3. No change to ticket semantics (single-use, expiry, departure binding all preserved).

## ADR-011: Voice Provider Interface (MOCK default) + Dual ETA/Geofence Trigger (V2.1)
- **Context**: F11 arrival calls must never dial real numbers by accident in demo/dev, yet the LIVE path must be a drop-in provider swap. Arrival alerts must fire reliably whether the trigger is time-based, distance-based, or the demo clock.
- **Decision**: (1) All telephony goes through a provider interface with **MOCK as the default mode** (`VoiceProviderMode` on every campaign/call row): mock dials are labelled `SIMULATION` in UI/logs/responses and never return a real `providerCallId`. LIVE requires `VOICE_LIVE_ENABLED=true` + non-prod allowlist + per-campaign/daily caps (config schema in contracts). Webhooks are signature-verified; no real call is claimed unless LIVE and the provider returned an id. (2) Campaign trigger is **dual**: ETA ≤ `arrivalTriggerMinutes` (default 5) **OR** distance-along-route ≤ `arrivalTriggerMetres` (default 500), whichever first — time covers slow final approaches, distance covers schedule drift; one campaign per (departure, stop) via unique constraint makes double-firing impossible.
- **Consequences**: Demo/introspection paths are always safe; cost exposure is opt-in and capped; consent/quiet-hours/opt-out are evaluated before dialling (SKIPPED_* statuses) with SMS/push fallback. Templates are pre-approved per language (variables only) — the LLM may draft translations offline but never sends free-form text to phones. Phone numbers encrypted at rest, masked in every read path, deleted 30 days after trip completion.
