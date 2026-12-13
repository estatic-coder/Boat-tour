-- Migration 003: V2 innovation-pack tables (contracts-v2, Stage 0b).
-- Additive only; idempotent (IF NOT EXISTS). Hash-chain columns on
-- ai_decisions are nullable so pre-v2 rows remain valid (chain genesis).

ALTER TABLE ai_decisions ADD COLUMN IF NOT EXISTS prev_hash TEXT;
ALTER TABLE ai_decisions ADD COLUMN IF NOT EXISTS hash TEXT;
CREATE INDEX IF NOT EXISTS idx_ai_decisions_hash_chain ON ai_decisions (created_at, id);

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id UUID PRIMARY KEY,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seats INTEGER NOT NULL CHECK (seats >= 1),
  status TEXT NOT NULL CHECK (status IN ('WAITING','OFFERED','ACCEPTED','EXPIRED','LEFT')),
  position INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_waitlist_dep_status ON waitlist_entries (departure_id, status, created_at);

CREATE TABLE IF NOT EXISTS waitlist_offers (
  id UUID PRIMARY KEY,
  entry_id UUID NOT NULL REFERENCES waitlist_entries(id) ON DELETE CASCADE,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  seats INTEGER NOT NULL CHECK (seats >= 1),
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','DECLINED','EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS share_links (
  id UUID PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS weather_guard_preferences (
  booking_id UUID PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fallback TEXT NOT NULL CHECK (fallback IN ('RESCHEDULE','REFUND')),
  preferred_departure_id UUID REFERENCES departures(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guide_replacement_recommendations (
  id UUID PRIMARY KEY,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  guide_id UUID NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  match_score DOUBLE PRECISION NOT NULL CHECK (match_score >= 0 AND match_score <= 100),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RECOMMENDED','APPROVED','REJECTED')),
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offline_checkin_queue_log (
  id UUID PRIMARY KEY,
  device_id TEXT NOT NULL DEFAULT '',
  ticket_id UUID NOT NULL,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  kid TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('ACCEPTED','DUPLICATE','INVALID_SIGNATURE','EXPIRED','UNKNOWN_TICKET')),
  device_checked_in_at TIMESTAMPTZ,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Single-use enforcement mirror: one ACCEPTED row per ticket, ever.
CREATE UNIQUE INDEX IF NOT EXISTS uq_offline_checkin_accepted_ticket
  ON offline_checkin_queue_log (ticket_id) WHERE outcome = 'ACCEPTED';
