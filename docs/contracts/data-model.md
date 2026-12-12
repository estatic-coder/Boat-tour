# Polyglot Data Model & ER Diagram

## 1. PostgreSQL Relational Schema (Source of Truth)

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : places
    USERS ||--o| GUIDES : "profile for"
    TOURS ||--o{ DEPARTURES : schedules
    GUIDES ||--o{ DEPARTURES : leads
    DEPARTURES ||--o{ BOOKINGS : contains
    DEPARTURES ||--o{ AI_DECISIONS : evaluated_by
    DEPARTURES ||--o{ ADMIN_ALERTS : triggers
    BOOKINGS ||--o{ PAYMENTS : paid_by
    BOOKINGS ||--o{ REFUNDS : refunded_by
    BOOKINGS ||--o| TICKETS : issues
    TICKETS ||--o{ CHECKINS : verified_by
    USERS ||--o{ AUDIT_LOGS : performs
    LEGACY_IMPORT_FILES ||--o{ LEGACY_DEAD_LETTERS : rejects

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string role "TOURIST|GUIDE|ADMIN"
        timestamptz created_at
    }
    GUIDES {
        uuid id PK
        uuid user_id FK
        string[] languages
        string phone_masked
        boolean verified
    }
    TOURS {
        uuid id PK
        string slug UK
        string title
        string category "BOAT|HIKE|CITY_WALK"
        string location_name
        string pickup_point_name
        float pickup_lat
        float pickup_lng
        string[] languages
        int price_inr
        int duration_mins
    }
    DEPARTURES {
        uuid id PK
        uuid tour_id FK
        uuid guide_id FK
        timestamptz starts_at
        timestamptz ends_at
        string language
        int capacity
        int seats_remaining "CHECK >= 0"
        string status "SCHEDULED|BOARDING|EN_ROUTE|ARRIVED|COMPLETED|CANCELLED"
        string pickup_status "NOT_STARTED|EN_ROUTE|ARRIVED"
        timestamptz guide_arrived_at
        boolean missing_guide_alerted
    }
    BOOKINGS {
        uuid id PK
        uuid departure_id FK
        uuid user_id FK
        int seats
        int total_inr
        string status "PENDING_PAYMENT|CONFIRMED|CANCELLED|RESCHEDULED|REFUNDED|CHECKED_IN"
        string idempotency_key UK
        string external_ref UK "Legacy CSV idempotency key"
        uuid rescheduled_from_booking_id FK
        timestamptz created_at
    }
    PAYMENTS {
        uuid id PK
        uuid booking_id FK
        int amount_inr
        string method "MOCK_UPI|MOCK_CARD|LEGACY_CASH"
        string status "CAPTURED|FAILED"
        string idempotency_key UK
        timestamptz created_at
    }
    REFUNDS {
        uuid id PK
        uuid booking_id FK
        int amount_inr
        string reason
        string status "COMPLETED"
        string idempotency_key UK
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
    CHECKINS {
        uuid id PK
        uuid ticket_id FK
        uuid departure_id FK
        uuid guide_id FK
        string outcome "VALID|ALREADY_USED|EXPIRED|INVALID_SIGNATURE|WRONG_DEPARTURE"
        timestamptz checked_in_at
    }
    AI_DECISIONS {
        uuid id PK
        uuid departure_id FK
        string agent_mode "GEMINI|SIMULATION"
        string model_name
        jsonb weather_snapshot
        jsonb risk_evaluation
        jsonb tool_calls
        string recommended_action "PROCEED|MONITOR|CANCEL"
        string executed_action "NONE|CANCELLED"
        float confidence
        string rationale
        string admin_override_action
        timestamptz created_at
    }
    ADMIN_ALERTS {
        uuid id PK
        uuid departure_id FK
        string alert_type "MISSING_GUIDE_30M|WEATHER_RISK|LEGACY_DEAD_LETTER"
        string severity "WARN|CRITICAL"
        string message
        boolean acknowledged
        timestamptz created_at
    }
    OUTBOX_EVENTS {
        uuid id PK
        string topic
        string aggregate_id
        jsonb payload
        timestamptz created_at
        timestamptz published_at
    }
    PROCESSED_EVENTS {
        uuid event_id PK
        string consumer_group
        timestamptz processed_at
    }
    AUDIT_LOGS {
        uuid id PK
        uuid actor_id FK
        string actor_role
        string action
        string target_type
        string target_id
        jsonb metadata
        timestamptz created_at
    }
    LEGACY_IMPORT_FILES {
        uuid id PK
        string filename
        string sha256 UK
        int rows_total
        int rows_imported
        int rows_failed
        timestamptz imported_at
    }
    LEGACY_DEAD_LETTERS {
        uuid id PK
        uuid import_file_id FK
        int row_number
        jsonb raw_row
        string error_reason
        timestamptz created_at
    }
```

## 2. MongoDB Collections (NoSQL)

| Collection | Purpose | Key Fields & Indexes |
|---|---|---|
| `tour_photos` | Attributed tour photography & captions | `tourId` (idx), `url`, `attribution`, `isCover`, `sortOrder` |
| `reviews` | Tourist reviews & ratings per tour | `tourId` (idx), `userId`, `authorDisplay`, `rating` (1–5), `comment`, `createdAt` |
| `gps_logs` | Time-series GPS breadcrumbs from pickup buses/guides | `departureId` + `recordedAt` (compound idx), `lat`, `lng`, `speedKmh`, `headingDeg`, `pickupStatus` |
| `notifications_log` | Mock SMS / Push / In-app notification sink | `userId` (idx), `bookingId`, `channel` (`IN_APP\|MOCK_SMS\|MOCK_PUSH`), `title`, `body`, `read`, `createdAt` |

## 3. Redis Keyspace & Atomic Operations

| Key Pattern | Type | TTL / Behavior | Purpose |
|---|---|---|---|
| `seats:dep:{departureId}` | String (Int) | Persistent while active | Source for atomic Lua seat decrement (`DECRBY`) and compensation (`INCRBY`) |
| `cache:tours:{queryHash}` | String (JSON) | 60s TTL (explicitly invalidated on booking/cancel) | Read-through catalog & availability cache |
| `pickup:latest:{departureId}` | Hash / JSON | 24h TTL | Latest GPS coordinates, speed, heading, ETA, `pickupStatus` |
| `ratelimit:{ipOrUser}:{route}` | Counter | Window TTL (60s) | Sliding/fixed-window BFF rate limiting |
| `demo:clock_offset_mins` | String (Int) | Persistent until reset | Accelerated demo clock offset for 30-min missing-guide alert trigger |
