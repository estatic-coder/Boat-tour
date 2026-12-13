# Data Model — Kerala Excursions Platform (Stage 0 proposal)

> **Status: PROPOSAL pending owner approval** (`docs/contract-requests.md` CR-003).
> This file specifies the prompt shared-block model. The existing implementation
> model lives in `docs/contracts/data-model.md` (ADR-004) and differs in table
> names and a few fields (e.g. `pickup_points` table, `guide_payouts`,
> `notifications` vs `notifications_log`, `legacy_imports` vs `legacy_import_files`,
> Mongo `tour_media`/`gps_pickup_logs` vs `tour_photos`/`gps_logs`). Do **not**
> treat either as `contracts-v1` until the owner reconciles them. Tagging
> `contracts-v1` happens only after explicit approval.

## 1. PostgreSQL tables (source of truth)

| Table | Key columns | Constraints / notes |
|---|---|---|
| `users` | `id` uuid PK, `email` unique, `password_hash`, `full_name`, `role` (`tourist`\|`guide`\|`admin`), `created_at` | Role enforced server-side from JWT claims; frontend state never grants authority. |
| `guides` | `id` uuid PK, `user_id` FK→users (1:1), `languages` text[], `phone_masked`, `verified`, `payout_details_ref` | A guide is a user with `role=guide` plus profile row. |
| `tours` | `id` uuid PK, `slug` unique, `title`, `description`, `category` (`BOAT`\|`HIKE`\|`CITY_WALK`), `location_name`, `price_inr`, `duration_mins`, `cover_photo_url` | Languages on departures (per-departure guide language) and/or tour-level list; see CR-003. |
| `departures` | `id` uuid PK, `tour_id` FK, `guide_id` FK nullable, `pickup_point_id` FK, `starts_at`, `ends_at`, `language`, `capacity`, `seats_booked`, `status` (`SCHEDULED`\|`AT_RISK`\|`CANCELLED`\|`DEPARTED`\|`COMPLETED`), `guide_status` (`NOT_STARTED`\|`EN_ROUTE`\|`ARRIVED`), `guide_arrived_at`, `missing_guide_alerted` boolean | `CHECK (seats_booked >= 0 AND seats_booked <= capacity)`. `seatsRemaining = capacity - seats_booked` derived; Redis `seats:{departureId}` is the atomic hot counter, Postgres is durable truth. |
| `pickup_points` | `id` uuid PK, `tour_id` FK, `name`, `lat`, `lng`, `instructions`, `is_default` | Real Kerala coordinates (Alleppey jetty, Munnar town, Trivandrum museum) seeded in Stage 1. |
| `bookings` | `id` uuid PK, `departure_id` FK, `user_id` FK, `seats`, `total_inr`, `status` (`PENDING`\|`CONFIRMED`\|`CHECKED_IN`\|`CANCELLED`\|`RESCHEDULED`\|`REFUNDED`), `idempotency_key` unique, `external_ref` unique nullable (legacy), `rescheduled_from_booking_id` FK nullable, `created_at`, `updated_at` | `Idempotency-Key` unique constraint is mandatory for create/reschedule/refund; replay returns original row. |
| `tickets` | `id` uuid PK, `booking_id` FK unique, `departure_id` FK, `nonce` unique, `hmac_sig`, `status` (`ACTIVE`\|`USED`\|`REVOKED`\|`EXPIRED`), `expires_at`, `checked_in_at` | QR payload contains ONLY `ticketId`, `departureId`, `exp`, `nonce`, `sig` (HMAC-SHA256) — zero PII/payment data. Single-use enforced transactionally (row lock + status transition). |
| `payments` | `id` uuid PK, `booking_id` FK, `amount_inr`, `method` (`MOCK_UPI`\|`MOCK_CARD`\|`LEGACY_CASH`), `status` (`CAPTURED`\|`FAILED`), `idempotency_key` unique, `created_at` | Mock gateway only in demo; idempotent capture. |
| `refunds` | `id` uuid PK, `booking_id` FK, `amount_inr`, `reason`, `status`, `idempotency_key` unique, `created_at` | Full refund on explicit tourist choice after cancellation. |
| `guide_payouts` | `id` uuid PK, `guide_id` FK, `departure_id` FK, `amount_inr`, `status` (`PENDING`\|`PAID`\|`HELD`), `created_at` | New in prompt model (absent in current ADR-004 model); see CR-003. |
| `agent_decisions` | `id` uuid PK, `departure_id` FK, `agent_mode` (`GEMINI`\|`SIMULATION`), `model_name` nullable, `weather_snapshot` jsonb, `risk_evaluation` jsonb, `recommended_action`, `decision_action` (`RECOMMENDED`\|`EXECUTED`\|`OVERRIDDEN`), `executed_action`, `confidence`, `rationale`, `override_by` FK nullable, `override_reason`, `created_at` | Schema: `agent-decision.schema.json`. Never claim Gemini when `SIMULATION`. |
| `agent_tool_calls` | `id` uuid PK, `decision_id` FK, `tool`, `input` jsonb, `output` jsonb, `sequence`, `created_at` | One row per tool invocation; same 5-tool interface in GEMINI and SIMULATION modes. |
| `audit_logs` | `id` uuid PK, `actor_id` FK, `actor_role`, `action`, `target_type`, `target_id`, `metadata` jsonb, `created_at` | Append-only; admin-only read. |
| `notifications` | `id` uuid PK, `user_id` FK, `booking_id` FK nullable, `channel` (`IN_APP`\|`MOCK_SMS`\|`MOCK_PUSH`), `title`, `body`, `read`, `created_at` | Persisted mock sink when no SMS/push credentials (graceful degradation). Current code keeps this in Mongo `notifications_log`; see CR-003. |
| `outbox_events` | `id` uuid PK, `topic`, `key`, `aggregate_id`, `payload` jsonb (full envelope), `created_at`, `published_at` nullable | Transactional outbox relayed to Redpanda. **Never call this "Debezium CDC"** — Debezium is an optional P2 profile only. |
| `legacy_imports` | `id` uuid PK, `file_name`, `sha256` unique, `rows_total`, `rows_imported`, `rows_failed`, `status`, `imported_at` | SHA-256 file registry prevents duplicate file imports. |
| `legacy_dead_letters` | `id` uuid PK, `import_id` FK, `row_number`, `raw_row` jsonb, `error_reason`, `created_at` | Invalid rows (bad date, unknown tour code, negative seats, …) land here + errors CSV. |

### ER diagram

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    USERS ||--o| GUIDES : "profile for"
    GUIDES ||--o{ DEPARTURES : leads
    GUIDES ||--o{ GUIDE_PAYOUTS : earns
    TOURS ||--o{ DEPARTURES : schedules
    TOURS ||--o{ PICKUP_POINTS : defines
    PICKUP_POINTS ||--o{ DEPARTURES : "meets at"
    DEPARTURES ||--o{ BOOKINGS : contains
    DEPARTURES ||--o{ AGENT_DECISIONS : evaluated_by
    DEPARTURES ||--o{ GUIDE_PAYOUTS : pays_for
    AGENT_DECISIONS ||--o{ AGENT_TOOL_CALLS : traces
    BOOKINGS ||--o{ PAYMENTS : paid_by
    BOOKINGS ||--o{ REFUNDS : refunded_by
    BOOKINGS ||--o| TICKETS : issues
    BOOKINGS ||--o{ NOTIFICATIONS : notifies
    USERS ||--o{ AUDIT_LOGS : performs
    LEGACY_IMPORTS ||--o{ LEGACY_DEAD_LETTERS : rejects

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string role "tourist|guide|admin"
        timestamptz created_at
    }
    GUIDES {
        uuid id PK
        uuid user_id FK
        string languages
        string phone_masked
        boolean verified
    }
    TOURS {
        uuid id PK
        string slug UK
        string title
        string category "BOAT|HIKE|CITY_WALK"
        string location_name
        int price_inr
        int duration_mins
    }
    PICKUP_POINTS {
        uuid id PK
        uuid tour_id FK
        string name
        float lat
        float lng
        string instructions
        boolean is_default
    }
    DEPARTURES {
        uuid id PK
        uuid tour_id FK
        uuid guide_id FK
        uuid pickup_point_id FK
        timestamptz starts_at
        timestamptz ends_at
        string language "en|ml|hi|fr"
        int capacity
        int seats_booked "CHECK <= capacity"
        string status "SCHEDULED|AT_RISK|CANCELLED|DEPARTED|COMPLETED"
        string guide_status "NOT_STARTED|EN_ROUTE|ARRIVED"
        timestamptz guide_arrived_at
        boolean missing_guide_alerted
    }
    BOOKINGS {
        uuid id PK
        uuid departure_id FK
        uuid user_id FK
        int seats
        int total_inr
        string status "PENDING|CONFIRMED|CHECKED_IN|CANCELLED|RESCHEDULED|REFUNDED"
        string idempotency_key UK
        string external_ref UK "legacy idempotency"
        uuid rescheduled_from_booking_id FK
        timestamptz created_at
    }
    TICKETS {
        uuid id PK
        uuid booking_id FK
        uuid departure_id FK
        string nonce UK
        string hmac_sig
        string status "ACTIVE|USED|REVOKED|EXPIRED"
        timestamptz expires_at
    }
    PAYMENTS {
        uuid id PK
        uuid booking_id FK
        int amount_inr
        string method
        string status "CAPTURED|FAILED"
        string idempotency_key UK
    }
    REFUNDS {
        uuid id PK
        uuid booking_id FK
        int amount_inr
        string reason
        string status
        string idempotency_key UK
    }
    GUIDE_PAYOUTS {
        uuid id PK
        uuid guide_id FK
        uuid departure_id FK
        int amount_inr
        string status "PENDING|PAID|HELD"
    }
    AGENT_DECISIONS {
        uuid id PK
        uuid departure_id FK
        string agent_mode "GEMINI|SIMULATION"
        string model_name
        jsonb weather_snapshot
        jsonb risk_evaluation
        string recommended_action
        string decision_action "RECOMMENDED|EXECUTED|OVERRIDDEN"
        float confidence
        string rationale
    }
    AGENT_TOOL_CALLS {
        uuid id PK
        uuid decision_id FK
        string tool
        jsonb input
        jsonb output
        int sequence
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK
        string actor_role
        string action
        string target_type
        string target_id
        jsonb metadata
    }
    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        uuid booking_id FK
        string channel "IN_APP|MOCK_SMS|MOCK_PUSH"
        string title
        string body
        boolean read
    }
    OUTBOX_EVENTS {
        uuid id PK
        string topic
        string key
        string aggregate_id
        jsonb payload
        timestamptz published_at
    }
    LEGACY_IMPORTS {
        uuid id PK
        string file_name
        string sha256 UK
        int rows_total
        int rows_imported
        int rows_failed
        string status
    }
    LEGACY_DEAD_LETTERS {
        uuid id PK
        uuid import_id FK
        int row_number
        jsonb raw_row
        string error_reason
    }
```

## 2. MongoDB collections

| Collection | Purpose | Key fields / indexes |
|---|---|---|
| `tour_media` | Attributed placeholder photos per tour | `tourId` (idx), `url`, `attribution`, `isCover`, `sortOrder` |
| `reviews` | Tourist reviews/ratings | `tourId` (idx), `userId`, `authorDisplay`, `rating` 1–5, `comment`, `createdAt` |
| `gps_pickup_logs` | Time-series GPS breadcrumbs | compound idx `departureId`+`reportedAt`; **TTL index on `reportedAt` (30 days)**; `lat`, `lng`, `speedKmh`, `headingDeg`, `guideStatus` |

> Name divergence vs current code (`tour_photos`, `gps_logs`): CR-003.

## 3. Redis keys

| Key pattern | Type | TTL / behavior | Purpose |
|---|---|---|---|
| `seats:{departureId}` | String (int) | Persistent while departure is bookable | Atomic Lua decrement/increment hot counter; rebuilt from Postgres by warm-up script (Stage 1). |
| `departures:{date}` | Set/String (JSON) | Expires end-of-day + 1h | Same-day departure index for `?date=&sameDay=true` search. |
| `qr:used:{ticketId}` | String | Until ticket expiry + 1h | Single-use replay guard mirror (Postgres ticket status remains authoritative). |
| `ratelimit:*` | Counter | Window TTL (60s) | BFF rate limiting per user/IP + route. |

## 4. Cache invalidation rules

1. **Seat book / cancel / reschedule / refund** → `DECRBY`/`INCRBY seats:{departureId}` in the same Lua/compensation flow; delete `departures:{date}` entries whose seat counts changed (or decrement cached JSON). Postgres `seats_booked` updated in the booking transaction; Redis is never the durable truth.
2. **Tour/departure admin edits** → invalidate `departures:{date}` for affected dates and any tour-search cache key.
3. **Departure cancelled / status changed** → invalidate `departures:{date}`, publish `departure.cancelled`, never serve stale `SCHEDULED` seats.
4. **GPS update** → overwrite latest-position key (TTL 24h); append to Mongo `gps_pickup_logs` (TTL 30d).
5. **Ticket check-in** → set `qr:used:{ticketId}` and transition Postgres ticket `ACTIVE→USED` transactionally; a Redis hit without Postgres confirmation must still verify against Postgres on the guide path.
6. **Demo reset** (`POST /demo/reset`) → flush demo keys (`seats:*`, `departures:*`, `qr:used:*`, `ratelimit:*` demo buckets), re-seed Postgres, re-warm `seats:{departureId}` from Postgres.

## 5. V2 additions (Stage 0b proposal — pending `contracts-v2` approval)

### 5.1 Decision hash chain (F3)

`agent_decisions` gains `prev_hash TEXT` and `hash TEXT` (hex lowercase).
Canonical row (the only hashed content):

```text
canonical = JSON.stringify({ agentMode, confidence, departureId, decisionId, rationale, recommendedAction, riskScore })
  keys sorted lexicographically, no whitespace, UTF-8; numbers via standard JSON encoding
hash      = SHA-256(prev_hash + canonical)   // string concatenation, hex output
genesis   prev_hash = "GENESIS"
```

Verification (`GET /decisions/verify-chain`): walk rows in `(created_at, id)`
order, recompute each hash from stored `prev_hash` + canonical row, confirm
stored `hash` matches and linkage (`prev_hash` == previous row's `hash`).
First mismatch → `brokenAtDecisionId`. Verification endpoint is read-only
recomputation; receipts expose `chainValid` computed at read time.

### 5.2 New tables

| Table | Key columns | Notes |
|---|---|---|
| `waitlist_entries` | `id`, `departure_id` FK, `user_id` FK, `seats`, `status` (`WAITING`\|`OFFERED`\|`ACCEPTED`\|`EXPIRED`\|`LEFT`), `position`, `created_at`, `updated_at` | Unique active entry per (user, departure). |
| `waitlist_offers` | `id`, `entry_id` FK, `departure_id` FK, `seats`, `status` (`PENDING`\|`ACCEPTED`\|`DECLINED`\|`EXPIRED`), `expires_at`, `created_at` | Expiry job offers next in queue; accept uses booking idempotency. |
| `share_links` | `id`, `booking_id` FK, `token_hash` (SHA-256 hex, unique), `expires_at`, `created_at`, `revoked_at` | Raw token never stored. Lookup by hash; expired → HTTP 410. |
| `weather_guard_preferences` | `booking_id` PK/FK, `user_id` FK, `fallback` (`RESCHEDULE`\|`REFUND`), `preferred_departure_id` FK nullable, `updated_at` | Preference only — execution still requires explicit confirm tap. |
| `guide_replacement_recommendations` | `id`, `departure_id` FK, `guide_id` FK, `match_score`, `reason`, `status` (`RECOMMENDED`\|`APPROVED`\|`REJECTED`), `approved_by` FK nullable, `created_at` | Recommendation never auto-assigns; admin approve only. |
| `offline_checkin_queue_log` | `id`, `device_id`, `ticket_id`, `departure_id`, `kids`, `outcome` (sync outcome enum), `device_checked_in_at`, `synced_at` | Audit of batch sync. No precise tourist location stored (device time only). Unique (ticket_id) for accepted rows (single-use). |

### 5.3 Ed25519 QR signing (F8) — supersedes HMAC for v2 tickets

- **v2 QR payload** (compact JSON, base64url): `{ v:2, t:ticketId, d:departureId, exp, n:nonce, kid, s:sig }`.
  Zero PII/payment data (unchanged invariant). `sig` = Ed25519 signature over
  ASCII `"<t>.<d>.<exp>.<n>.<kid>"`.
- **Private key**: env `QR_ED25519_PRIVATE_KEY_PEM`, server-side only, only in
  the issuing service (catalog-booking). Never in fixtures/logs/repos.
- **Public key**: distributed via `GET /guide/offline-bundle` and
  `GET /tickets/public-key` (SPKI PEM). `kid` = first 16 hex chars of
  `SHA-256(trimmed publicKeyPem)` (trimming makes env/derived/file PEMs agree). Guide devices verify offline; server re-verifies
  signature + single-use transactionally on POST `/guide/checkins/sync`.
- **Rotation**: publish new pubkey+kid (both endpoints), issue new tickets
  with new kid, accept old kid during overlap window, then retire.
- **Transition**: v1 HMAC tickets (`tickets` table `hmac_sig`) remain
  verifiable until expiry (ticket `version` column distinguishes); ticket
  issuance flips to Ed25519 behind `contracts-v2` approval. Rationale: see
  ADR-010 in `docs/technical-decisions.md`.

### 5.4 Privacy invariants (v2)

- F4 pickup assistant computes on-device; no location endpoint or storage.
- Share links: hashed tokens, expiring, read-only status, zero PII fields.
- Concierge tools are read-only (`search_tours`, `get_health_score`); no
  booking/cancellation mutations reachable from `/concierge/query`.
- Offline queue log stores outcomes + device timestamps only, no GPS.

## 6. V2.1 additions (Stage 0c proposal — pending `contracts-v2.1` approval)

### 6.1 Route + trip tables (F10)

| Table | Key columns | Notes |
|---|---|---|
| `routes` | `id` PK, `tour_id` FK nullable, `departure_id` FK nullable, `geojson` jsonb (LineString), `total_distance_m` numeric, `created_at` | Exactly one of tour/departure scope (CHECK). GeoJSON demo geometry labelled as such in UI when seeded. |
| `route_stops` | `id` PK, `route_id` FK, `position` int, `name`, `lat`, `lng`, `distance_along_m`, `kind` (`PICKUP`\|`WAYPOINT`\|`DOCK`), `grace_minutes` int default 0 | Ordered by `distance_along_m`; unique(route_id, position). |
| `trip_progress` | `departure_id` PK/FK, `phase` (`BOARDING`\|`CRUISING`\|`APPROACHING`\|`ARRIVED`\|`COMPLETED`), `progress_pct`, `distance_remaining_m`, `current_stop_id` FK nullable, `boat_lat`, `boat_lng`, `bearing_deg`, `updated_at` | Latest snapshot per departure; history via `trip.phase.changed` events + outbox. |

```mermaid
erDiagram
    TOURS ||--o{ ROUTES : "has (tour scope)"
    DEPARTURES ||--o{ ROUTES : "has (departure scope)"
    ROUTES ||--o{ ROUTE_STOPS : "ordered stops"
    DEPARTURES ||--o| TRIP_PROGRESS : "live state"
    DEPARTURES ||--o{ VOICE_CAMPAIGNS : "triggers"
    ROUTE_STOPS ||--o{ VOICE_CAMPAIGNS : "per stop"
    VOICE_CAMPAIGNS ||--o{ VOICE_CALLS : "dials"
    BOOKINGS ||--o{ VOICE_CALLS : "called for"
    BOOKINGS ||--o| WEATHER_GUARD_PREFERENCES : "guard pref (v2)"
    DEPARTURES ||--o{ GUIDE_REPLACEMENT_RECOMMENDATIONS : "candidates (v2)"
```

### 6.2 Voice campaign tables (F11)

| Table | Key columns | Notes |
|---|---|---|
| `voice_campaigns` | `id` PK, `departure_id` FK, `stop_id` FK, `status` (`IN_PROGRESS`\|`COMPLETED`\|`FAILED`), `trigger_reason` (`ETA`\|`GEOFENCE`\|`MANUAL`), `provider_mode` (`MOCK`\|`LIVE`), `started_at`, `completed_at`, `total_calls` | **UNIQUE (departure_id, stop_id)** — one campaign per stop; re-triggers return the existing row (idempotency). |
| `voice_calls` | `id` PK, `campaign_id` FK, `booking_id` FK, `phone_e164_encrypted` (ciphertext; never plaintext at rest), `phone_masked` (`+91*****1234` display form), `language`, `status` (CallStatus enum), `attempts`, `response` (CallResponse), `provider_call_id` nullable, `error` nullable, `created_at`, `updated_at` | Unique (campaign_id, booking_id). Masked form is the only phone representation in API/logs/events. |
| `voice_templates` | `id` PK, `language`, `key` (e.g. `arrival_eta`), `text` (with `{{firstName}} {{tour}} {{stop}} {{etaMinutes}}` vars), `version`, `approved_at` | Pre-approved texts only; LLM may draft translations offline, never sends free-form text to phones. Unique (language, key, version). |

### 6.3 Bookings additions (F11 consent)

`phone_e164_encrypted` (AES-GCM ciphertext; key from env `PHONE_ENCRYPTION_KEY`, server-side only),
`voice_call_consent` boolean default false, `consent_at` timestamptz nullable,
`preferred_language` (`en`\|`ml`\|`hi`\|`fr`) nullable.
Consent changes (`PUT /me/voice-consent`) update all future bookings for the user + set `consent_at`.

### 6.4 Retention + privacy (F11)

- **Phone deletion**: `phone_e164_encrypted` nulled by retention job at
  `trip_completed_at + 30 days` (audit-safe: masked form retained in call log).
- Quiet hours (default 21:00–07:00 local) skip unless the departure itself is
  inside the window; opt-outs (`OPTED_OUT`) never dialled; no-consent →
  `SKIPPED_NO_CONSENT` (SMS/push fallback instead).
- LIVE cost safety: requires `VOICE_LIVE_ENABLED=true`, non-prod allowlist
  `VOICE_TEST_ALLOWLIST` (E.164 comma list), `perCampaignCallCap` +
  `dailyCallCap` from `voice-arrival-config.schema.json`; anything else is
  `MOCK` and labelled `SIMULATION`.
- Webhook signatures: HMAC-SHA256 over raw body with `VOICE_WEBHOOK_SECRET`
  (header `x-voice-signature`); badge `provider_mode` flows into every
  campaign/call row so mock vs real is always auditable.
