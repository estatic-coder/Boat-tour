CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('TOURIST', 'GUIDE', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guides (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  languages TEXT[] NOT NULL,
  phone_masked TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS tours (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('BOAT', 'HIKE', 'CITY_WALK')),
  location_name TEXT NOT NULL,
  pickup_point_name TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  languages TEXT[] NOT NULL,
  price_inr INTEGER NOT NULL CHECK (price_inr >= 0),
  duration_mins INTEGER NOT NULL CHECK (duration_mins > 0)
);

CREATE TABLE IF NOT EXISTS departures (
  id UUID PRIMARY KEY,
  tour_id UUID NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  guide_id UUID NOT NULL REFERENCES guides(id),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en', 'ml', 'hi', 'fr')),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  seats_remaining INTEGER NOT NULL CHECK (seats_remaining >= 0),
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'BOARDING', 'EN_ROUTE', 'ARRIVED', 'COMPLETED', 'CANCELLED')),
  pickup_status TEXT NOT NULL CHECK (pickup_status IN ('NOT_STARTED', 'EN_ROUTE', 'ARRIVED')),
  guide_arrived_at TIMESTAMPTZ,
  missing_guide_alerted BOOLEAN NOT NULL DEFAULT FALSE,
  route_waypoints JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY,
  departure_id UUID NOT NULL REFERENCES departures(id),
  user_id UUID NOT NULL REFERENCES users(id),
  seats INTEGER NOT NULL CHECK (seats > 0),
  total_inr INTEGER NOT NULL CHECK (total_inr >= 0),
  status TEXT NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'RESCHEDULED', 'REFUNDED', 'CHECKED_IN')),
  idempotency_key TEXT UNIQUE,
  external_ref TEXT UNIQUE,
  rescheduled_from_booking_id UUID REFERENCES bookings(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  method TEXT NOT NULL CHECK (method IN ('MOCK_UPI', 'MOCK_CARD', 'LEGACY_CASH')),
  status TEXT NOT NULL CHECK (status IN ('CAPTURED', 'FAILED')),
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED')),
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  departure_id UUID NOT NULL REFERENCES departures(id),
  nonce TEXT NOT NULL UNIQUE,
  hmac_sig TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'USED', 'REVOKED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS checkins (
  id UUID PRIMARY KEY,
  ticket_id UUID REFERENCES tickets(id),
  departure_id UUID NOT NULL REFERENCES departures(id),
  guide_id UUID NOT NULL REFERENCES guides(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('VALID', 'ALREADY_USED', 'EXPIRED', 'INVALID_SIGNATURE', 'WRONG_DEPARTURE', 'CANCELLED_DEPARTURE')),
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_decisions (
  id UUID PRIMARY KEY,
  departure_id UUID NOT NULL REFERENCES departures(id),
  agent_mode TEXT NOT NULL CHECK (agent_mode IN ('GEMINI', 'SIMULATION')),
  model_name TEXT NOT NULL,
  weather_snapshot JSONB NOT NULL,
  risk_evaluation JSONB NOT NULL,
  tool_calls JSONB NOT NULL,
  recommended_action TEXT NOT NULL CHECK (recommended_action IN ('PROCEED', 'MONITOR', 'CANCEL')),
  executed_action TEXT NOT NULL CHECK (executed_action IN ('NONE', 'CANCELLED')),
  confidence DOUBLE PRECISION NOT NULL,
  rationale TEXT NOT NULL,
  admin_override_action TEXT,
  admin_override_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_alerts (
  id UUID PRIMARY KEY,
  departure_id UUID REFERENCES departures(id),
  alert_type TEXT NOT NULL CHECK (alert_type IN ('MISSING_GUIDE_30M', 'WEATHER_RISK', 'LEGACY_DEAD_LETTER')),
  severity TEXT NOT NULL CHECK (severity IN ('WARN', 'CRITICAL')),
  message TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY,
  topic TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox_events (created_at) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS processed_events (
  event_id UUID NOT NULL,
  consumer_group TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, consumer_group)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legacy_import_files (
  id UUID PRIMARY KEY,
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL UNIQUE,
  rows_total INTEGER NOT NULL,
  rows_imported INTEGER NOT NULL,
  rows_failed INTEGER NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legacy_dead_letters (
  id UUID PRIMARY KEY,
  import_file_id UUID NOT NULL REFERENCES legacy_import_files(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  raw_row JSONB NOT NULL,
  error_reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
