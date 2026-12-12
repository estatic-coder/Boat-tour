-- Migration 002: additive prompt-model tables (Stage 0 proposal, CR-003).
-- Additive only: running code keeps using embedded pickup fields on tours/
-- departures, Mongo notifications_log, and legacy_import_files. These tables
-- exist so the prompt data-model (pickup_points, guide_payouts, notifications)
-- can be adopted by migration later without a flag-day. All statements are
-- idempotent (IF NOT EXISTS) so `make migrate` is safe to re-run.

CREATE TABLE IF NOT EXISTS pickup_points (
  id UUID PRIMARY KEY,
  tour_id UUID NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  instructions TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pickup_points_tour ON pickup_points (tour_id);

CREATE TABLE IF NOT EXISTS guide_payouts (
  id UUID PRIMARY KEY,
  guide_id UUID NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
  departure_id UUID NOT NULL REFERENCES departures(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'PAID', 'HELD')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_guide_payouts_guide ON guide_payouts (guide_id);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('IN_APP', 'MOCK_SMS', 'MOCK_PUSH')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC);
