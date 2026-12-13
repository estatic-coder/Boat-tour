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

-- V2 innovation-pack seed (Stage 1 additions): sold-out departure for waitlist,
-- 5-entry hash chain, pending offer, share link (token hashed), Weather Guard
-- preferences, missing-guide replacement recommendations. Idempotent.
INSERT INTO departures (id, tour_id, guide_id, starts_at, ends_at, language, capacity, seats_remaining, status, pickup_status, guide_arrived_at, missing_guide_alerted, route_waypoints) VALUES
  ('44444444-4444-4444-8444-444444444407', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
    date_trunc('day', NOW()) + INTERVAL '1 day 5 hours', date_trunc('day', NOW()) + INTERVAL '1 day 7 hours', 'en', 12, 0, 'SCHEDULED', 'NOT_STARTED', NULL, FALSE,
    '[{"lat":9.4901,"lng":76.3264,"label":"Alleppey KSRTC Bus Stand"},{"lat":9.5009,"lng":76.3435,"label":"Finishing Point Jetty (Pickup)"}]'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO ai_decisions (id, departure_id, agent_mode, model_name, weather_snapshot, risk_evaluation, tool_calls, recommended_action, executed_action, confidence, rationale, admin_override_action, admin_override_reason, created_at, prev_hash, hash) VALUES
  ('88888888-8888-4888-8888-888888888901', '44444444-4444-4444-8444-444444444401', 'SIMULATION', 'scripted-simulation', '{"source":"FIXTURE"}'::jsonb, '{"riskScore":22}'::jsonb, '[]'::jsonb, 'PROCEED', 'NONE', 0.81, 'Clear morning; boat risk low.', NULL, NULL, NOW() - INTERVAL '4 hours', 'GENESIS', '28eb0b992eca9529d33a007ef8cf126ffe073347bafde66f5945eae1b7b18a24'),
  ('88888888-8888-4888-8888-888888888902', '44444444-4444-4444-8444-444444444401', 'SIMULATION', 'scripted-simulation', '{"source":"FIXTURE"}'::jsonb, '{"riskScore":48}'::jsonb, '[]'::jsonb, 'MONITOR', 'NONE', 0.73, 'Rain building offshore; monitor band.', NULL, NULL, NOW() - INTERVAL '3 hours', '28eb0b992eca9529d33a007ef8cf126ffe073347bafde66f5945eae1b7b18a24', '04afe7c6f60d492b6eb688f3d11a52ae73f78f0f4d06aaa6439028a70d0a6d6d'),
  ('88888888-8888-4888-8888-888888888903', '44444444-4444-4444-8444-444444444401', 'SIMULATION', 'scripted-simulation', '{"source":"FIXTURE"}'::jsonb, '{"riskScore":67}'::jsonb, '[]'::jsonb, 'MONITOR', 'NONE', 0.76, 'Rain approaching boat monitor threshold; hourly re-evaluation.', NULL, NULL, NOW() - INTERVAL '2 hours', '04afe7c6f60d492b6eb688f3d11a52ae73f78f0f4d06aaa6439028a70d0a6d6d', '4600d6d08a92bb3586c4c789b5bcff0a119006d99ba8dff5e6b94575ba45cd7f'),
  ('88888888-8888-4888-8888-888888888904', '44444444-4444-4444-8444-444444444401', 'GEMINI', 'google/gemini-2.5-flash', '{"source":"FIXTURE"}'::jsonb, '{"riskScore":84}'::jsonb, '[]'::jsonb, 'CANCEL', 'NONE', 0.88, 'Hard threshold breach likely; recommend cancel pending policy check.', NULL, NULL, NOW() - INTERVAL '1 hours', '4600d6d08a92bb3586c4c789b5bcff0a119006d99ba8dff5e6b94575ba45cd7f', 'ccf814873f32ae12595dbfed9ff58555a6a25d7d94d3f3bf226b2b7a085d5deb'),
  ('88888888-8888-4888-8888-888888888905', '44444444-4444-4444-8444-444444444401', 'GEMINI', 'google/gemini-2.5-flash', '{"source":"FIXTURE"}'::jsonb, '{"riskScore":92}'::jsonb, '[]'::jsonb, 'CANCEL', 'CANCELLED', 0.94, 'Hard threshold breach confirmed: heavy rain plus thunderstorm risk.', NULL, NULL, NOW() - INTERVAL '0 hours', 'ccf814873f32ae12595dbfed9ff58555a6a25d7d94d3f3bf226b2b7a085d5deb', '715ae0b36b110a5cbb79db31e05d025c003593f6d17e4dfe5f58c680328d2d8e')
ON CONFLICT (id) DO NOTHING;

INSERT INTO waitlist_entries (id, departure_id, user_id, seats, status, position, created_at) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01', '44444444-4444-4444-8444-444444444407', '11111111-1111-4111-8111-111111111101', 2, 'WAITING', 1, NOW() - INTERVAL '2 hours')
ON CONFLICT (id) DO NOTHING;


INSERT INTO share_links (id, booking_id, token_hash, expires_at) VALUES
  ('12121212-1212-4121-8121-121212121299', '55555555-5555-4555-8555-555555555501', '4898e348afced6892e3078de5d6baa98a9396e86b84b73158da480fd132ebe02', NOW() + INTERVAL '4 hours')
ON CONFLICT (id) DO NOTHING;

INSERT INTO weather_guard_preferences (booking_id, user_id, fallback, preferred_departure_id) VALUES
  ('55555555-5555-4555-8555-555555555501', '11111111-1111-4111-8111-111111111102', 'RESCHEDULE', '44444444-4444-4444-8444-444444444402'),
  ('55555555-5555-4555-8555-555555555502', '11111111-1111-4111-8111-111111111101', 'REFUND', NULL)
ON CONFLICT (booking_id) DO NOTHING;

INSERT INTO guide_replacement_recommendations (id, departure_id, guide_id, match_score, reason, status) VALUES
  ('12121212-1212-4121-8121-121212121201', '44444444-4444-4444-8444-444444444404', '22222222-2222-4222-8222-222222222202', 92, 'Malayalam+English coverage, free at departure time', 'RECOMMENDED'),
  ('12121212-1212-4121-8121-121212121202', '44444444-4444-4444-8444-444444444404', '22222222-2222-4222-8222-222222222203', 84, 'French+English coverage, free at departure time', 'RECOMMENDED')
ON CONFLICT (id) DO NOTHING;


INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key, external_ref, created_at) VALUES
  ('55555555-5555-4555-8555-555555555507', '44444444-4444-4444-8444-444444444407', '11111111-1111-4111-8111-111111111102', 2, 3700, 'CONFIRMED', 'seed-idem-5507', NULL, NOW() - INTERVAL '2 hours')
ON CONFLICT (id) DO NOTHING;


-- V2.1 seed section (migration 004): routes/stops, templates, consent mix (fake reserved-range numbers only).
INSERT INTO routes (id, departure_id, geojson, total_distance_m) VALUES ('12121212-1212-4121-8121-121212121210', '44444444-4444-4444-8444-444444444401', '{"type": "LineString", "coordinates": [[76.3388, 9.495], [76.339465, 9.494375], [76.340378, 9.493444], [76.341463, 9.492375], [76.342644, 9.491333], [76.343849, 9.490486], [76.345, 9.49], [76.346109, 9.489859], [76.347237, 9.489926], [76.348387, 9.490187], [76.349563, 9.49063], [76.350766, 9.491238], [76.352, 9.492], [76.353229, 9.49294], [76.354444, 9.494074], [76.355688, 9.495375], [76.357, 9.496815], [76.358424, 9.498366], [76.36, 9.5], [76.361757, 9.501757], [76.363667, 9.503667], [76.365687, 9.505687], [76.367778, 9.507778], [76.369896, 9.509896], [76.372, 9.512], [76.374109, 9.514086], [76.376259, 9.516185], [76.378438, 9.518313], [76.38063, 9.520481], [76.382822, 9.522706], [76.385, 9.525], [76.387201, 9.527419], [76.389444, 9.529963], [76.391688, 9.532563], [76.393889, 9.535148], [76.396007, 9.53765], [76.398, 9.54], [76.399875, 9.542197], [76.401667, 9.544296], [76.403375, 9.546313], [76.405, 9.548259], [76.406542, 9.55015], [76.408, 9.552], [76.409421, 9.553898], [76.410815, 9.555852], [76.412125, 9.55775], [76.413296, 9.559481], [76.414273, 9.560935], [76.415, 9.562]]}'::jsonb, 12137.4) ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131301', '12121212-1212-4121-8121-121212121210', 0, 'Punnamada Finishing Point', 9.495, 76.3388, 0.0, 'PICKUP') ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131302', '12121212-1212-4121-8121-121212121210', 1, 'Canal View Bridge (Mancompu)', 9.512, 76.372, 4834.0, 'WAYPOINT') ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131303', '12121212-1212-4121-8121-121212121210', 2, 'Kuttanad Dock', 9.562, 76.415, 12137.4, 'DOCK') ON CONFLICT (id) DO NOTHING;
INSERT INTO routes (id, tour_id, geojson, total_distance_m) VALUES ('12121212-1212-4121-8121-121212121211', '33333333-3333-4333-8333-333333333302', '{"type": "LineString", "coordinates": [[77.0595, 10.0889], [77.05991, 10.089505], [77.060541, 10.090211], [77.061322, 10.091024], [77.062182, 10.091946], [77.06305, 10.092981], [77.063854, 10.094134], [77.064522, 10.095409], [77.064983, 10.096809], [77.065166, 10.098338], [77.065, 10.1], [77.064404, 10.101954], [77.063406, 10.104282], [77.062102, 10.106879], [77.060583, 10.109635], [77.058944, 10.112444], [77.057277, 10.115197], [77.055676, 10.117787], [77.054234, 10.120106], [77.053044, 10.122046], [77.0522, 10.1235]]}'::jsonb, 4406.8) ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131311', '12121212-1212-4121-8121-121212121211', 0, 'Munnar Town Post Office', 10.0889, 77.0595, 0.0, 'PICKUP') ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131312', '12121212-1212-4121-8121-121212121211', 1, 'Tea Museum Gate', 10.1, 77.065, 1433.9, 'WAYPOINT') ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131313', '12121212-1212-4121-8121-121212121211', 2, 'Rajamalai Base Gate', 10.1235, 77.0522, 4406.8, 'DOCK') ON CONFLICT (id) DO NOTHING;
INSERT INTO routes (id, tour_id, geojson, total_distance_m) VALUES ('12121212-1212-4121-8121-121212121212', '33333333-3333-4333-8333-333333333303', '{"type": "LineString", "coordinates": [[76.9525, 8.4875], [76.952111, 8.487238], [76.951567, 8.486867], [76.950925, 8.486431], [76.950244, 8.485978], [76.949583, 8.485552], [76.949, 8.4852], [76.94846, 8.48491], [76.947911, 8.484644], [76.947381, 8.484406], [76.9469, 8.4842], [76.946497, 8.48403], [76.9462, 8.4839]]}'::jsonb, 802.6) ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131321', '12121212-1212-4121-8121-121212121212', 0, 'Thampanoor Central', 8.4875, 76.9525, 0.0, 'PICKUP') ON CONFLICT (id) DO NOTHING;
INSERT INTO route_stops (id, route_id, position, name, lat, lng, distance_along_m, kind) VALUES ('13131313-1313-4131-8131-131313131322', '12121212-1212-4121-8121-121212121212', 1, 'East Fort Heritage Arch', 8.4839, 76.9462, 802.6, 'DOCK') ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222201', 'en', 'arrival_eta', 'Hello {{firstName}}, your {{tour}} boat reaches {{stop}} in about {{etaMinutes}} minutes. Press 1 if you are on your way, 2 if you need more time.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222202', 'ml', 'arrival_eta', 'ഹലോ {{firstName}}, നിങ്ങളുടെ {{tour}} ബോട്ട് {{etaMinutes}} മിനിറ്റിനുള്ളിൽ {{stop}}-ൽ എത്തും. വരുന്നുണ്ടെങ്കിൽ 1 അമർത്തുക, കൂടുതൽ സമയം വേണമെങ്കിൽ 2 അമർത്തുക.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222203', 'hi', 'arrival_eta', 'नमस्ते {{firstName}}, आपकी {{tour}} नाव {{etaMinutes}} मिनट में {{stop}} पहुँचेगी। आ रहे हों तो 1 दबाएँ, और समय चाहिए तो 2 दबाएँ।', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222204', 'fr', 'arrival_eta', 'Bonjour {{firstName}}, votre bateau {{tour}} arrive à {{stop}} dans environ {{etaMinutes}} minutes. Appuyez sur 1 si vous êtes en route, sur 2 si vous avez besoin de plus de temps.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222211', 'en', 'weather_cancellation', 'Important TideWatch weather notice: Hello {{firstName}}, your {{tour}} trip has been cancelled due to unclear and unsafe weather ({{reason}}). Open your TideWatch pass to reschedule or claim a full refund in one tap. Press 1 to confirm you heard this notice, or 2 to request callback help.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222212', 'ml', 'weather_cancellation', 'പ്രധാന TideWatch കാലാവസ്ഥാ അറിയിപ്പ്: നമസ്കാരം {{firstName}}, അനിശ്ചിതവും സുരക്ഷിതമല്ലാത്തതുമായ കാലാവസ്ഥ ({{reason}}) കാരണം നിങ്ങളുടെ {{tour}} യാത്ര റദ്ദാക്കിയിരിക്കുന്നു. മറ്റൊരു സമയത്തേക്ക് മാറ്റാനോ റീഫണ്ടിനോ TideWatch തുറക്കുക. സ്ഥിരീകരിക്കാൻ 1 അമർത്തുക, സഹായത്തിനായി 2 അമർത്തുക.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222213', 'hi', 'weather_cancellation', 'महत्वपूर्ण TideWatch मौसम सूचना: नमस्ते {{firstName}}, अनिश्चित और असुरक्षित मौसम ({{reason}}) के कारण आपकी {{tour}} यात्रा रद्द कर दी गई है। रीशेड्यूल या तुरंत रिफंड के लिए TideWatch खोलें। पुष्टि के लिए 1 दबाएँ, सहायता के लिए 2 दबाएँ।', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO voice_templates (id, language, key, text, version) VALUES ('22222222-2222-4222-8222-222222222214', 'fr', 'weather_cancellation', 'Avis météo TideWatch important : Bonjour {{firstName}}, votre excursion {{tour}} est annulée en raison d''une météo incertaine ({{reason}}). Ouvrez TideWatch pour reprogrammer ou obtenir un remboursement immédiat. Tapez 1 pour confirmer, 2 pour demander de l''aide.', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO users (id, email, password_hash, full_name, role) VALUES ('11111111-1111-4111-8111-111111111103', 'chloe@demo.test', encode(digest('DemoUser!2026','sha256'),'hex'), 'Chloe Dubois', 'TOURIST') ON CONFLICT (id) DO NOTHING;
UPDATE bookings SET phone_e164_encrypted='DEMO:+910000010001', voice_call_consent=TRUE, consent_at=NOW()-INTERVAL '1 day', preferred_language='ml' WHERE id='55555555-5555-4555-8555-555555555501';
INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key, phone_e164_encrypted, voice_call_consent, consent_at, preferred_language, created_at) VALUES ('55555555-5555-4555-8555-555555555508', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111102', 1, 1850, 'CONFIRMED', 'seed-idem-5508', 'DEMO:+910000010008', FALSE, NULL, 'en', NOW() - INTERVAL '3 hours') ON CONFLICT (id) DO NOTHING;
INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key, phone_e164_encrypted, voice_call_consent, consent_at, preferred_language, created_at) VALUES ('55555555-5555-4555-8555-555555555509', '44444444-4444-4444-8444-444444444401', '11111111-1111-4111-8111-111111111103', 2, 3700, 'CONFIRMED', 'seed-idem-5509', 'DEMO:+910000010009', TRUE, NOW() - INTERVAL '2 hours', 'fr', NOW() - INTERVAL '2 hours') ON CONFLICT (id) DO NOTHING;
INSERT INTO user_voice_preferences (user_id, phone_e164_encrypted, phone_masked, voice_call_consent, consent_at, preferred_language) VALUES ('11111111-1111-4111-8111-111111111101', 'DEMO:+910000010001', '+91*****1001', TRUE, NOW() - INTERVAL '1 day', 'ml') ON CONFLICT (user_id) DO NOTHING;
INSERT INTO user_voice_preferences (user_id, phone_e164_encrypted, phone_masked, voice_call_consent, consent_at, preferred_language) VALUES ('11111111-1111-4111-8111-111111111102', 'DEMO:+910000010008', '+91*****1008', FALSE, NOW() - INTERVAL '5 days', 'en') ON CONFLICT (user_id) DO NOTHING;
INSERT INTO trip_progress (departure_id, phase, progress_pct, distance_remaining_m, current_stop_id, boat_lat, boat_lng, bearing_deg, speed_mps) VALUES ('44444444-4444-4444-8444-444444444401', 'BOARDING', 0, 12137.4, '13131313-1313-4131-8131-131313131301', 9.4950, 76.3388, 0, 6) ON CONFLICT (departure_id) DO NOTHING;

COMMIT;
-- MongoDB reviews/photos are seeded by the application demo seed
-- (services/catalog-booking); this SQL file covers Postgres only.
