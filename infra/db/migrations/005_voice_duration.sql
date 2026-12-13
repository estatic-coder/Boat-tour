-- Migration 005: answered-call duration for avg time-to-answer metric (F11).
ALTER TABLE voice_calls ADD COLUMN IF NOT EXISTS duration_seconds INTEGER;
