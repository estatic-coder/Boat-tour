-- SEEDED DEMO DATA ONLY (idempotent). Safe to re-run: every insert is
-- ON CONFLICT DO NOTHING. Used by `make seed`. The application-level demo
-- seed (services/catalog-booking resetAndSeedDemoData, used by `make demo`)
-- remains authoritative for runtime; this SQL mirrors the same DEMO_IDS and
-- required scenarios for the migrate/ops path.
-- IDs below mirror packages/shared-types DEMO_IDS (users 1111..., guides
-- 2222..., tours 3333..., departures 4444..., bookings 5555...).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

BEGIN;

-- Users: 2 tourists, 6 guides, 1 admin (demo.test addresses per prompt block;
-- passwords are the code's demo passwords, sha256-hex like the app seed).
INSERT INTO users (id, email, password_hash, full_name, role) VALUES
  ('11111111-1111-4111-8111-111111111101', 'tourist@demo.test', encode(digest('DemoUser!2026', 'sha256'), 'hex'), 'Ananya Nair (Demo Tourist)', 'TOURIST'),
  ('11111111-1111-4111-8111-111111111102', 'liam@demo.test', encode(digest('DemoUser!2026', 'sha256'), 'hex'), 'Liam OBrien (Demo Tourist)', 'TOURIST'),
  ('11111111-1111-4111-8111-111111111201', 'guide@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Arjun Menon (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111202', 'meera@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Meera Pillai (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111203', 'jean@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Jean Dubois (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111204', 'guide4@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Divya Krishnan (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111205', 'guide5@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Rahul Verma (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111206', 'guide6@demo.test', encode(digest('DemoGuide!2026', 'sha256'), 'hex'), 'Sara Thomas (Demo Guide)', 'GUIDE'),
  ('11111111-1111-4111-8111-111111111301', 'admin@demo.test', encode(digest('DemoAdmin!2026', 'sha256'), 'hex'), 'Priya Admin (Demo Admin)', 'ADMIN')
ON CONFLICT DO NOTHING;

-- Guide profiles (6 guides; first 3 mirror DEMO_IDS).
INSERT INTO guides (id, user_id, languages, phone_masked, verified) VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111201', ARRAY['en','ml'], '+91 ••• ••• 2101', TRUE),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111202', ARRAY['en','ml','fr'], '+91 ••• ••• 2102', TRUE),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111203', ARRAY['fr','en'], '+91 ••• ••• 2103', TRUE),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111204', ARRAY['ml','hi'], '+91 ••• ••• 2104', TRUE),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111205', ARRAY['hi','en'], '+91 ••• ••• 2105', TRUE),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111206', ARRAY['en','ml','hi','fr'], '+91 ••• ••• 2106', TRUE)
ON CONFLICT (id) DO NOTHING;

-- Tours: Alleppey backwater boat, Munnar hike, Trivandrum city walk.
INSERT INTO tours (id, slug, title, description, category, location_name, pickup_point_name, pickup_lat, pickup_lng, languages, price_inr, duration_mins) VALUES
  ('33333333-3333-4333-8333-333333333301', 'alleppey-backwater-boat', 'Alleppey Backwater Boat Tour', 'Shikara ride through Alleppey canals with a licensed local guide.', 'BOAT', 'Alleppey', 'Finishing Point Jetty (Pickup)', 9.5009, 76.3435, ARRAY['en','ml','hi','fr'], 1850, 120),
  ('33333333-3333-4333-8333-333333333302', 'munnar-tea-garden-hike', 'Munnar Tea Garden Hike', 'Guided sunrise hike through Munnar tea gardens to Rajamalai base.', 'HIKE', 'Munnar', 'Rajamalai Base Gate (Pickup)', 10.1235, 77.0522, ARRAY['en','ml','hi'], 1450, 180),
  ('33333333-3333-4333-8333-333333333303', 'trivandrum-heritage-walk', 'Trivandrum Heritage Walk', 'City walk past Padmanabhapuram-era streets, East Fort and museums.', 'CITY_WALK', 'Trivandrum', 'East Fort Heritage Arch (Pickup)', 8.4839, 76.9462, ARRAY['en','ml','fr'], 950, 90)
ON CONFLICT (id) DO NOTHING;

-- Departures (times relative to seed run so the demo works on any day).
-- Required scenarios:
--  4401 Alleppey morning  = weather-cancellable demo departure (inject RAIN)
--  4402 Alleppey covered  = tomorrow alternative for 4401 one-tap reschedule
--  4403 Munnar sunrise    = borderline weather, needs admin attention
--  4404 Trivandrum walk   = starts in ~20 mins, NO guide check-in (missing-guide)
--  4405 Trivandrum evening= nearly full, EXACTLY 2 seats left (concurrency demo)
INSERT INTO departures (id, tour_id, guide_id, starts_at, ends_at, language, capacity, seats_remaining, status, pickup_status, guide_arrived_at, missing_guide_alerted, route_waypoints) VALUES
  ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
    date_trunc('day', NOW()) + INTERVAL '4 hours', date_trunc('day', NOW()) + INTERVAL '6 hours', 'en', 12, 8, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":9.4901,"lng":76.3264,"label":"Alleppey KSRTC Bus Stand"},{"lat":9.5009,"lng":76.3435,"label":"Finishing Point Jetty (Pickup)"}]'::jsonb),
  ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222204',
    date_trunc('day', NOW()) + INTERVAL '1 day 4 hours', date_trunc('day', NOW()) + INTERVAL '1 day 6 hours', 'ml', 14, 11, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":9.4901,"lng":76.3264,"label":"Alleppey KSRTC Bus Stand"},{"lat":9.5009,"lng":76.3435,"label":"Finishing Point Jetty (Pickup)"}]'::jsonb),
  ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202',
    date_trunc('day', NOW()) + INTERVAL '1 hour', date_trunc('day', NOW()) + INTERVAL '4 hours', 'en', 10, 6, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":10.0889,"lng":77.0595,"label":"Munnar Town Post Office"},{"lat":10.1235,"lng":77.0522,"label":"Rajamalai Base Gate (Pickup)"}]'::jsonb),
  ('44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222203',
    NOW() + INTERVAL '20 minutes', NOW() + INTERVAL '110 minutes', 'fr', 15, 12, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":8.4875,"lng":76.9525,"label":"Thampanoor Central"},{"lat":8.4839,"lng":76.9462,"label":"East Fort Heritage Arch (Pickup)"}]'::jsonb),
  ('44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222206',
    date_trunc('day', NOW()) + INTERVAL '8 hours', date_trunc('day', NOW()) + INTERVAL '9 hours 30 minutes', 'en', 12, 2, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":8.4875,"lng":76.9525,"label":"Thampanoor Central"},{"lat":8.4839,"lng":76.9462,"label":"East Fort Heritage Arch (Pickup)"}]'::jsonb),
  ('44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222205',
    date_trunc('day', NOW()) + INTERVAL '1 day 2 hours', date_trunc('day', NOW()) + INTERVAL '1 day 5 hours', 'hi', 10, 10, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":10.0889,"lng":77.0595,"label":"Munnar Town Post Office"},{"lat":10.1235,"lng":77.0522,"label":"Rajamalai Base Gate (Pickup)"}]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Bookings in varied states (CONFIRMED x2, CHECKED_IN, PENDING_PAYMENT, REFUNDED).
INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key, external_ref, created_at) VALUES
  ('55555555-5555-4555-8555-555555555501', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111102', 2, 3700, 'CONFIRMED', 'seed-idem-5501', NULL, NOW() - INTERVAL '2 hours'),
  ('55555555-5555-4555-8555-555555555502', '44444444-4444-4444-8444-444444444403', '11111111-1111-4111-8111-111111111101', 3, 4350, 'CONFIRMED', 'seed-idem-5502', NULL, NOW() - INTERVAL '3 hours'),
  ('55555555-5555-4555-8555-555555555503', '44444444-4444-4444-8444-444444444405', '11111111-1111-4111-8111-111111111101', 2, 1900, 'CHECKED_IN', 'seed-idem-5503', NULL, NOW() - INTERVAL '1 hour'),
  ('55555555-5555-4555-8555-555555555504', '44444444-4444-4444-8444-444444444402', '11111111-1111-4111-8111-111111111102', 4, 7400, 'PENDING_PAYMENT', 'seed-idem-5504', NULL, NOW() - INTERVAL '30 minutes'),
  ('55555555-5555-4555-8555-555555555505', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111101', 1, 1850, 'REFUNDED', 'seed-idem-5505', 'LEGACY-SEED-5505', NOW() - INTERVAL '1 day')
ON CONFLICT (id) DO NOTHING;

COMMIT;
-- MongoDB reviews/photos are seeded by the application demo seed
-- (services/catalog-booking); this SQL file covers Postgres only.
