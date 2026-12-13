-- Migration 004: V2.1 F10/F11 tables (contracts-v2.1). Additive + idempotent.
-- Booking consent columns; phone stored encrypted (AES-GCM 'v1:...' or the
-- labelled dev-seed 'DEMO:plain' prefix) — masked form derived on read.

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS phone_e164_encrypted TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS voice_call_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS preferred_language TEXT;

-- Allow VOICE_RESPONSE admin alerts (guide visibility of NEED_MORE_TIME).
DO $$
BEGIN
  ALTER TABLE admin_alerts DROP CONSTRAINT IF EXISTS admin_alerts_alert_type_check;
  ALTER TABLE admin_alerts ADD CONSTRAINT admin_alerts_alert_type_check
    CHECK (alert_type IN ('MISSING_GUIDE_30M','WEATHER_RISK','LEGACY_DEAD_LETTER','VOICE_RESPONSE'));
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS routes (
  id UUID PRIMARY KEY,
  tour_id UUID REFERENCES tours(id) ON DELETE CASCADE,
  departure_id UUID REFERENCES departures(id) ON DELETE CASCADE,
  geojson JSONB NOT NULL,
  total_distance_m DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT routes_scope_check CHECK ((tour_id IS NOT NULL) <> (departure_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS route_stops (
  id UUID PRIMARY KEY,
  route_id UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  distance_along_m DOUBLE PRECISION NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PICKUP','WAYPOINT','DOCK')),
  grace_minutes INTEGER NOT NULL DEFAULT 0,
  UNIQUE (route_id, position)
);

CREATE TABLE IF NOT EXISTS trip_progress (
  departure_id UUID PRIMARY KEY REFERENCES departures(id) ON DELETE CASCADE,
  phase TEXT NOT NULL CHECK (phase IN ('BOARDING','CRUISING','APPROACHING','ARRIVED','COMPLETED')),
  progress_pct DOUBLE PRECISION NOT NULL,
  distance_remaining_m DOUBLE PRECISION NOT NULL,
  current_stop_id UUID REFERENCES route_stops(id) ON DELETE SET NULL,
  boat_lat DOUBLE PRECISION,
  boat_lng DOUBLE PRECISION,
  bearing_deg DOUBLE PRECISION,
  speed_mps DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_voice_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone_e164_encrypted TEXT,
  phone_masked TEXT,
  voice_call_consent BOOLEAN NOT NULL DEFAULT FALSE,
  consent_at TIMESTAMPTZ,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS voice_campaigns (
  id UUID PRIMARY KEY,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  stop_id UUID NOT NULL REFERENCES route_stops(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('IN_PROGRESS','COMPLETED','FAILED')),
  trigger_reason TEXT NOT NULL CHECK (trigger_reason IN ('ETA','GEOFENCE','MANUAL')),
  provider_mode TEXT NOT NULL CHECK (provider_mode IN ('MOCK','LIVE')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  total_calls INTEGER NOT NULL DEFAULT 0,
  UNIQUE (departure_id, stop_id)
);

CREATE TABLE IF NOT EXISTS voice_calls (
  id UUID PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES voice_campaigns(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  phone_masked TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL CHECK (status IN ('QUEUED','RINGING','ANSWERED','NO_ANSWER','BUSY','FAILED','OPTED_OUT','SKIPPED_NO_CONSENT','SKIPPED_QUIET_HOURS')),
  attempts INTEGER NOT NULL DEFAULT 0,
  response TEXT NOT NULL DEFAULT 'NONE' CHECK (response IN ('COMING','NEED_MORE_TIME','NONE')),
  provider_call_id TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, booking_id)
);

CREATE TABLE IF NOT EXISTS voice_templates (
  id UUID PRIMARY KEY,
  language TEXT NOT NULL,
  key TEXT NOT NULL,
  text TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (language, key, version)
);
