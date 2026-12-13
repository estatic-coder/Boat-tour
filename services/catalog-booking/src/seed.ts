import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  ALLEPPEY_PICKUP_ROUTE,
  DEMO_CREDENTIALS,
  DEMO_IDS,
  MUNNAR_PICKUP_ROUTE,
  TRIVANDRUM_PICKUP_ROUTE,
} from '@excursions/shared-types';
import { signQrPayload } from '@excursions/observability';
import { seatKey } from './redis-seats.js';

function hashPassword(pw: string): string {
  return createHash('sha256').update(pw).digest('hex');
}

export async function resetAndSeedDemoData(
  pool: Pool,
  mongoDb: Db,
  redis: Redis,
  qrSecret: string,
): Promise<{ seededAt: string; tours: number; departures: number; bookings: number }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      TRUNCATE TABLE
        legacy_dead_letters, legacy_import_files, audit_logs, processed_events,
        outbox_events, admin_alerts, ai_decisions, checkins, tickets, refunds,
        payments, bookings, departures, tours, guides, users
      RESTART IDENTITY CASCADE
    `);

    // DEMO_PASSWORD (env) overrides all demo account passwords at seed time;
    // when unset, the DEMO_CREDENTIALS defaults below apply (UI login constants).
    const demoPw = (fallback: string) => process.env.DEMO_PASSWORD || fallback;
    const touristHash = hashPassword(demoPw(DEMO_CREDENTIALS.tourist.password));
    const guideHash = hashPassword(demoPw(DEMO_CREDENTIALS.guide.password));
    const adminHash = hashPassword(demoPw(DEMO_CREDENTIALS.admin.password));

    await client.query(
      `INSERT INTO users (id, email, password_hash, full_name, role) VALUES
       ($1, $2, $3, 'Ananya Nair', 'TOURIST'),
       ($4, 'liam@demo.test', $3, 'Liam Mercer', 'TOURIST'),
       ($5, $6, $7, 'Arjun Menon', 'GUIDE'),
       ($8, 'meera.guide@demo.test', $7, 'Meera Krishnan', 'GUIDE'),
       ($9, 'jean.guide@demo.test', $7, 'Jean-Luc Moreau', 'GUIDE'),
       ($10, $11, $12, 'Priya Varma', 'ADMIN')`,
      [
        DEMO_IDS.users.touristAnanya,
        DEMO_CREDENTIALS.tourist.email,
        touristHash,
        DEMO_IDS.users.touristLiam,
        DEMO_IDS.users.guideArjun,
        DEMO_CREDENTIALS.guide.email,
        guideHash,
        DEMO_IDS.users.guideMeera,
        DEMO_IDS.users.guideJean,
        DEMO_IDS.users.adminPriya,
        DEMO_CREDENTIALS.admin.email,
        adminHash,
      ],
    );

    await client.query(
      `INSERT INTO guides (id, user_id, languages, phone_masked, verified) VALUES
       ($1, $2, ARRAY['en','ml','hi'], '+91-98***-1102', TRUE),
       ($3, $4, ARRAY['en','ml'], '+91-98***-4418', TRUE),
       ($5, $6, ARRAY['en','fr'], '+91-94***-7720', TRUE)`,
      [
        DEMO_IDS.guides.arjun,
        DEMO_IDS.users.guideArjun,
        DEMO_IDS.guides.meera,
        DEMO_IDS.users.guideMeera,
        DEMO_IDS.guides.jean,
        DEMO_IDS.users.guideJean,
      ],
    );

    await client.query(
      `INSERT INTO tours (id, slug, title, description, category, location_name, pickup_point_name, pickup_lat, pickup_lng, languages, price_inr, duration_mins) VALUES
       ($1, 'alleppey-sunrise-backwater-boat',
        'Alleppey Sunrise Backwater Canoe & Kettuvallam Tour',
        'Glide through narrow Vembanad canals, coconut groves, and village toddy-tapping stops aboard a solar-assisted wooden shikara.',
        'BOAT', 'Alleppey Backwaters, Kerala', 'Finishing Point Jetty (Pickup)',
        9.5009, 76.3435, ARRAY['en','ml','hi'], 1850, 180),
       ($2, 'munnar-tea-ridge-mist-hike',
        'Munnar Tea Ridge & Shola Cloud-Forest Hike',
        'Guided high-altitude trail across emerald tea estates and Kurinji ridge viewpoints with masala chai stop.',
        'HIKE', 'Munnar Hills, Kerala', 'Rajamalai Base Gate (Pickup)',
        10.1235, 77.0522, ARRAY['en','ml'], 1400, 210),
       ($3, 'trivandrum-fort-spice-walk',
        'Trivandrum Heritage Fort & Spice Bazaar Walk',
        'Curated evening walk past Padmanabhapuram-style teak facades, Chalai spice alleys, and filter-coffee taverns.',
        'CITY_WALK', 'Trivandrum Old Fort, Kerala', 'East Fort Heritage Arch (Pickup)',
        8.4839, 76.9462, ARRAY['en','hi','fr'], 950, 120)`,
      [DEMO_IDS.tours.alleppeyBoat, DEMO_IDS.tours.munnarHike, DEMO_IDS.tours.trivandrumWalk],
    );

    const now = Date.now();
    const hour = 3600 * 1000;
    const departures = [
      {
        id: DEMO_IDS.departures.alleppeyMorning,
        tourId: DEMO_IDS.tours.alleppeyBoat,
        guideId: DEMO_IDS.guides.arjun,
        startsAt: new Date(now + 2 * hour),
        endsAt: new Date(now + 5 * hour),
        language: 'en',
        capacity: 12,
        seatsRemaining: 3,
        status: 'SCHEDULED',
        pickupStatus: 'NOT_STARTED',
        guideArrivedAt: null as Date | null,
        route: ALLEPPEY_PICKUP_ROUTE,
      },
      {
        id: DEMO_IDS.departures.alleppeyCoveredAlt,
        tourId: DEMO_IDS.tours.alleppeyBoat,
        guideId: DEMO_IDS.guides.meera,
        startsAt: new Date(now + 5.5 * hour),
        endsAt: new Date(now + 8.5 * hour),
        language: 'en',
        capacity: 14,
        seatsRemaining: 8,
        status: 'SCHEDULED',
        pickupStatus: 'NOT_STARTED',
        guideArrivedAt: null,
        route: ALLEPPEY_PICKUP_ROUTE,
      },
      {
        id: DEMO_IDS.departures.munnarSunrise,
        tourId: DEMO_IDS.tours.munnarHike,
        guideId: DEMO_IDS.guides.meera,
        startsAt: new Date(now + 3 * hour),
        endsAt: new Date(now + 6.5 * hour),
        language: 'ml',
        capacity: 10,
        seatsRemaining: 6,
        status: 'SCHEDULED',
        pickupStatus: 'NOT_STARTED',
        guideArrivedAt: new Date(now - 10 * 60 * 1000),
        route: MUNNAR_PICKUP_ROUTE,
      },
      {
        id: DEMO_IDS.departures.trivandrumMissingGuide,
        tourId: DEMO_IDS.tours.trivandrumWalk,
        guideId: DEMO_IDS.guides.arjun,
        startsAt: new Date(now + 45 * 60 * 1000), // 45m from now: advancing clock +20m triggers <30m alert!
        endsAt: new Date(now + 165 * 60 * 1000),
        language: 'en',
        capacity: 15,
        seatsRemaining: 9,
        status: 'SCHEDULED',
        pickupStatus: 'NOT_STARTED',
        guideArrivedAt: null,
        route: TRIVANDRUM_PICKUP_ROUTE,
      },
      {
        id: DEMO_IDS.departures.trivandrumEvening,
        tourId: DEMO_IDS.tours.trivandrumWalk,
        guideId: DEMO_IDS.guides.jean,
        startsAt: new Date(now + 7 * hour),
        endsAt: new Date(now + 9 * hour),
        language: 'fr',
        capacity: 12,
        seatsRemaining: 10,
        status: 'SCHEDULED',
        pickupStatus: 'NOT_STARTED',
        guideArrivedAt: null,
        route: TRIVANDRUM_PICKUP_ROUTE,
      },
    ];

    for (const d of departures) {
      await client.query(
        `INSERT INTO departures
         (id, tour_id, guide_id, starts_at, ends_at, language, capacity, seats_remaining, status, pickup_status, guide_arrived_at, missing_guide_alerted, route_waypoints)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,FALSE,$12::jsonb)`,
        [
          d.id,
          d.tourId,
          d.guideId,
          d.startsAt.toISOString(),
          d.endsAt.toISOString(),
          d.language,
          d.capacity,
          d.seatsRemaining,
          d.status,
          d.pickupStatus,
          d.guideArrivedAt ? d.guideArrivedAt.toISOString() : null,
          JSON.stringify(d.route),
        ],
      );
    }

    // Seed two varied confirmed bookings with valid signed QR tickets
    const seedBookings = [
      {
        bookingId: DEMO_IDS.bookings.liamAlleppeyConfirmed,
        departureId: DEMO_IDS.departures.alleppeyMorning,
        userId: DEMO_IDS.users.touristLiam,
        seats: 2,
        totalInr: 3700,
        expiresAt: new Date(now + 6 * hour),
      },
      {
        bookingId: DEMO_IDS.bookings.ananyaMunnarConfirmed,
        departureId: DEMO_IDS.departures.munnarSunrise,
        userId: DEMO_IDS.users.touristAnanya,
        seats: 1,
        totalInr: 1400,
        expiresAt: new Date(now + 7 * hour),
      },
    ];

    for (const sb of seedBookings) {
      await client.query(
        `INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6)`,
        [sb.bookingId, sb.departureId, sb.userId, sb.seats, sb.totalInr, `seed-${sb.bookingId}`],
      );
      await client.query(
        `INSERT INTO payments (id, booking_id, amount_inr, method, status, idempotency_key)
         VALUES ($1, $2, $3, 'MOCK_UPI', 'CAPTURED', $4)`,
        [randomUUID(), sb.bookingId, sb.totalInr, `seed-pay-${sb.bookingId}`],
      );
      const ticketId = randomUUID();
      const nonce = randomUUID();
      const { hmacSig } = signQrPayload(
        { ticketId, departureId: sb.departureId, expiresAt: sb.expiresAt, nonce },
        qrSecret,
      );
      await client.query(
        `INSERT INTO tickets (id, booking_id, departure_id, nonce, hmac_sig, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6)`,
        [ticketId, sb.bookingId, sb.departureId, nonce, hmacSig, sb.expiresAt.toISOString()],
      );
    }

    // Seed 1 pending AI weather decision on Munnar hike needing Admin attention
    await client.query(
      `INSERT INTO ai_decisions
       (id, departure_id, agent_mode, model_name, weather_snapshot, risk_evaluation, tool_calls, recommended_action, executed_action, confidence, rationale)
       VALUES ($1, $2, 'SIMULATION', 'deterministic-sim-v1', $3::jsonb, $4::jsonb, $5::jsonb, 'MONITOR', 'NONE', 0.58,
        'Moderate mist and ridge gusts (22 kt) near Munnar; below hard cancellation threshold. Flagged for Guide/Admin review.')`,
      [
        randomUUID(),
        DEMO_IDS.departures.munnarSunrise,
        JSON.stringify({ source: 'FIXTURE', rainMmPerHr: 4.2, windSpeedKnots: 22, visibilityKm: 3.1 }),
        JSON.stringify({ riskScore: 54, riskLevel: 'MODERATE', hardThresholdBreached: false }),
        JSON.stringify([{ tool: 'get_weather_forecast', input: { location: 'Munnar' } }]),
      ],
    );

    await client.query('COMMIT');

    // Sync Redis seat counters & clear stale caches/clock
    const keys = await redis.keys('cache:tours:*');
    if (keys.length > 0) await redis.del(...keys);
    await redis.del('demo:clock_offset_mins');
    for (const d of departures) {
      await redis.set(seatKey(d.id), String(d.seatsRemaining));
      await redis.del(`pickup:latest:${d.id}`);
    }

    // Seed MongoDB photos, reviews, and clear old GPS/notification logs
    await mongoDb.collection('tour_photos').deleteMany({});
    await mongoDb.collection('reviews').deleteMany({});
    await mongoDb.collection('gps_logs').deleteMany({});
    await mongoDb.collection('notifications_log').deleteMany({});

    await mongoDb.collection('tour_photos').insertMany([
      {
        tourId: DEMO_IDS.tours.alleppeyBoat,
        url: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80',
        attribution: 'Photo placeholder (Unsplash Kerala Backwaters)',
        isCover: true,
        sortOrder: 1,
      },
      {
        tourId: DEMO_IDS.tours.munnarHike,
        url: 'https://images.unsplash.com/photo-1593693411515-c20261bcad6e?auto=format&fit=crop&w=1000&q=80',
        attribution: 'Photo placeholder (Unsplash Munnar Tea Hills)',
        isCover: true,
        sortOrder: 1,
      },
      {
        tourId: DEMO_IDS.tours.trivandrumWalk,
        url: 'https://images.unsplash.com/photo-1582510003544-4d00b7f74220?auto=format&fit=crop&w=1000&q=80',
        attribution: 'Photo placeholder (Unsplash Kerala Heritage)',
        isCover: true,
        sortOrder: 1,
      },
    ]);

    await mongoDb.collection('reviews').insertMany([
      {
        tourId: DEMO_IDS.tours.alleppeyBoat,
        userId: DEMO_IDS.users.touristLiam,
        authorDisplay: 'Liam M.',
        rating: 5,
        comment: 'Live bus dot on the map saved us from waiting at the wrong jetty!',
        createdAt: new Date(),
      },
      {
        tourId: DEMO_IDS.tours.munnarHike,
        userId: DEMO_IDS.users.touristAnanya,
        authorDisplay: 'Ananya N.',
        rating: 5,
        comment: 'Meera knew every bird call and tea trail shortcut.',
        createdAt: new Date(),
      },
    ]);

    return {
      seededAt: new Date().toISOString(),
      tours: 3,
      departures: departures.length,
      bookings: seedBookings.length,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
