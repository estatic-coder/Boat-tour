import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import { MongoClient, type Db } from 'mongodb';
import type { Pool, PoolClient } from 'pg';
import {
  type AlternativeDeparture,
  type BookingResponse,
  type LanguageCode,
  type TourCategory,
  type TourSummary,
} from '@excursions/shared-types';
import {
  OutboxRelay,
  StructuredLogger,
  createEventEnvelope,
  createPgPool,
  derivePublicKeyPem,
  ed25519KeyId,
  insertOutboxEvent,
  normalizePem,
  encryptPhoneE164,
  maskPhoneE164,
  signQrPayload,
  signQrPayloadV2,
} from '@excursions/observability';
import { compensateSeatsAtomic, decrementSeatsAtomic, seatKey } from './redis-seats.js';
import { resetAndSeedDemoData } from './seed.js';

/** F9: storage form of a share token (SHA-256 hex; raw token never stored). */
export function hashShareToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** F7: deterministic replacement-guide scoring (language 0-50 + experience 0-30 + availability 20). */
export function scoreGuideReplacement(params: {
  guideLanguages: string[];
  departureLanguage: string;
  tourLanguages: string[];
  completedCount: number;
}): number {
  const langScore = params.guideLanguages.includes(params.departureLanguage)
    ? 50
    : params.guideLanguages.some((l) => params.tourLanguages.includes(l))
      ? 25
      : 0;
  const expScore = Math.min(30, params.completedCount * 3);
  return Math.min(100, langScore + expScore + 20);
}

export function rankAlternativeDepartures(
  origin: { tourId: string; category: TourCategory; locationName: string; startsAt: Date; language: LanguageCode },
  candidates: Array<{
    departureId: string;
    tourId: string;
    tourTitle: string;
    category: TourCategory;
    locationName: string;
    startsAt: Date;
    language: LanguageCode;
    seatsRemaining: number;
    priceInr: number;
  }>,
  neededSeats: number,
): AlternativeDeparture[] {
  return candidates
    .filter((c) => c.seatsRemaining >= neededSeats)
    .map((c) => {
      let score = 0;
      const reasons: string[] = [];
      if (c.tourId === origin.tourId) {
        score += 45;
        reasons.push('Same tour');
      } else if (c.category === origin.category) {
        score += 25;
        reasons.push('Similar tour type');
      }
      if (c.language === origin.language) {
        score += 25;
        reasons.push(`Language (${c.language})`);
      }
      if (c.locationName === origin.locationName) {
        score += 15;
        reasons.push('Nearby pickup');
      }
      const diffHours = Math.abs(c.startsAt.getTime() - origin.startsAt.getTime()) / 3600000;
      if (diffHours <= 6) {
        score += Math.round(15 - diffHours * 2);
        reasons.push('Same-day window');
      }
      return {
        departureId: c.departureId,
        tourId: c.tourId,
        tourTitle: c.tourTitle,
        category: c.category,
        locationName: c.locationName,
        startsAt: c.startsAt.toISOString(),
        language: c.language,
        seatsRemaining: c.seatsRemaining,
        priceInr: c.priceInr,
        matchScore: Math.max(10, Math.min(100, score)),
        reason: reasons.join(' · ') || 'Available replacement',
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

@Injectable()
export class CatalogBookingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new StructuredLogger('catalog-booking');
  private readonly pool: Pool = createPgPool();
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  private readonly mongoClient = new MongoClient(process.env.MONGO_URI ?? 'mongodb://localhost:27017/excursions_nosql');
  private mongoDb!: Db;
  private readonly outboxRelay = new OutboxRelay(this.pool, this.logger, 'catalog-booking-outbox');
  private readonly qrSecret = process.env.QR_HMAC_SECRET ?? 'change_me_qr_hmac_secret_at_least_32_chars';
  private readonly ed25519PrivateKey = normalizePem(process.env.QR_ED25519_PRIVATE_KEY_PEM);
  private readonly ed25519PublicKeyPem: string | undefined = this.ed25519PrivateKey
    ? derivePublicKeyPem(this.ed25519PrivateKey)
    : normalizePem(process.env.QR_ED25519_PUBLIC_KEY_PEM);
  private readonly qrKeyId = this.ed25519PublicKeyPem ? ed25519KeyId(this.ed25519PublicKeyPem) : '';
  private redisCacheHits = 0;
  private redisCacheMisses = 0;

  async onModuleInit(): Promise<void> {
    await this.mongoClient.connect();
    this.mongoDb = this.mongoClient.db('excursions_nosql');
    await this.outboxRelay.start();
    const { rows } = await this.pool.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM tours');
    if (Number(rows[0]?.count ?? 0) === 0) {
      await resetAndSeedDemoData(this.pool, this.mongoDb, this.redis, this.qrSecret);
      this.logger.info('Seeded initial Kerala demo dataset');
    } else {
      const deps = await this.pool.query<{ id: string; seats_remaining: number }>('SELECT id, seats_remaining FROM departures');
      for (const d of deps.rows) {
        await this.redis.setnx(seatKey(d.id), String(d.seats_remaining));
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.outboxRelay.stop();
    await this.redis.quit();
    await this.mongoClient.close();
    await this.pool.end();
  }

  /**
   * Prometheus exposition (DB-derived gauges on scrape; pattern follows
   * legacy-sync metricsText). Dashboard contract: infra/monitoring/README.md.
   * NOTE: *_total names are DB snapshots — rate() works demo-scale; values
   * reset when demo data reseeds.
   */
  async metricsText(): Promise<string> {
    const byStatus = await this.pool.query<{ status: string; n: string }>(
      'SELECT status, count(*)::text AS n FROM bookings GROUP BY status',
    );
    const seats = await this.pool.query<{ s: string }>(
      'SELECT COALESCE(sum(seats_remaining),0)::bigint::text AS s FROM departures',
    );
    const failedPayments = await this.pool.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM payments WHERE status = 'FAILED'",
    );
    const cancelledDeps = await this.pool.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM departures WHERE status = 'CANCELLED'",
    );
    const outcomeMap: Record<string, string> = {
      CONFIRMED: 'confirmed',
      REFUNDED: 'refunded',
      RESCHEDULED: 'rebooked',
      CANCELLED: 'cancelled',
      CHECKED_IN: 'checked_in',
      PENDING_PAYMENT: 'pending',
    };
    const num = (v: string | undefined): number => {
      const n = Number(v ?? '0');
      return Number.isFinite(n) ? n : 0;
    };
    const lines: string[] = [
      '# HELP excursions_bookings_total Bookings by outcome (DB snapshot).',
      '# TYPE excursions_bookings_total gauge',
    ];
    for (const r of byStatus.rows) {
      const outcome = outcomeMap[r.status] ?? r.status.toLowerCase();
      lines.push(`excursions_bookings_total{outcome="${outcome}"} ${num(r.n)}`);
    }
    lines.push(`excursions_bookings_total{outcome="error"} ${num(failedPayments.rows[0]?.n)}`);
    lines.push(
      '# HELP excursions_seats_available Seats remaining across departures.',
      '# TYPE excursions_seats_available gauge',
      `excursions_seats_available ${num(seats.rows[0]?.s)}`,
      '# HELP excursions_cancellations_total Cancelled departures (DB snapshot).',
      '# TYPE excursions_cancellations_total gauge',
      `excursions_cancellations_total ${num(cancelledDeps.rows[0]?.n)}`,
      '# HELP excursions_redis_hit_total Tour-cache Redis hits (in-memory counter, resets on restart).',
      '# TYPE excursions_redis_hit_total counter',
      `excursions_redis_hit_total ${this.redisCacheHits ?? 0}`,
      '# HELP excursions_redis_miss_total Tour-cache Redis misses (in-memory counter, resets on restart).',
      '# TYPE excursions_redis_miss_total counter',
      `excursions_redis_miss_total ${this.redisCacheMisses ?? 0}`,
      '# HELP excursions_service_up 1 when this scrape succeeded.',
      '# TYPE excursions_service_up gauge',
      'excursions_service_up 1',
      '',
    );
    return lines.join('\n');
  }

  async health() {
    await this.pool.query('SELECT 1');
    await this.redis.ping();
    await this.mongoDb.command({ ping: 1 });
    return { status: 'ok', service: 'catalog-booking' };
  }

  async resetDemo() {
    return resetAndSeedDemoData(this.pool, this.mongoDb, this.redis, this.qrSecret);
  }

  async authenticateUser(email: string, password: string) {
    const hash = createHash('sha256').update(password).digest('hex');
    const { rows } = await this.pool.query<{
      id: string;
      email: string;
      full_name: string;
      role: 'TOURIST' | 'GUIDE' | 'ADMIN';
      password_hash: string;
    }>('SELECT id, email, full_name, role, password_hash FROM users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user || user.password_hash !== hash) {
      return null;
    }
    return { id: user.id, email: user.email, fullName: user.full_name, role: user.role };
  }

  async listTours(filters: {
    sameDay?: boolean;
    language?: string;
    category?: string;
    q?: string;
  }): Promise<{ tours: TourSummary[]; cacheHit: boolean }> {
    const cacheKey = `cache:tours:${createHash('sha1').update(JSON.stringify(filters)).digest('hex')}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      this.redisCacheHits = (this.redisCacheHits ?? 0) + 1;
      return { tours: JSON.parse(cached) as TourSummary[], cacheHit: true };
    }
    this.redisCacheMisses = (this.redisCacheMisses ?? 0) + 1;

    const toursRes = await this.pool.query<{
      id: string;
      slug: string;
      title: string;
      description: string;
      category: TourCategory;
      location_name: string;
      pickup_point_name: string;
      pickup_lat: number;
      pickup_lng: number;
      languages: LanguageCode[];
      price_inr: number;
      duration_mins: number;
    }>('SELECT * FROM tours ORDER BY title ASC');

    const depsRes = await this.pool.query<{
      id: string;
      tour_id: string;
      guide_id: string;
      guide_name: string;
      starts_at: Date;
      ends_at: Date;
      language: LanguageCode;
      capacity: number;
      seats_remaining: number;
      status: any;
      pickup_status: any;
      guide_arrived_at: Date | null;
      missing_guide_alerted: boolean;
    }>(
      `SELECT d.*, u.full_name AS guide_name
       FROM departures d
       JOIN guides g ON g.id = d.guide_id
       JOIN users u ON u.id = g.user_id
       ORDER BY d.starts_at ASC`,
    );

    const photos = await this.mongoDb.collection('tour_photos').find({ isCover: true }).toArray();
    const reviewsAgg = await this.mongoDb
      .collection('reviews')
      .aggregate([{ $group: { _id: '$tourId', avgRating: { $avg: '$rating' } } }])
      .toArray();

    const photoMap = new Map(photos.map((p) => [String(p.tourId), String(p.url)]));
    const ratingMap = new Map(reviewsAgg.map((r) => [String(r._id), Number(Number(r.avgRating).toFixed(1))]));

    const todayStr = new Date().toISOString().slice(0, 10);
    const qLower = filters.q?.trim().toLowerCase();

    const summaries: TourSummary[] = [];
    for (const t of toursRes.rows) {
      if (filters.category && t.category !== filters.category) continue;
      if (
        qLower &&
        !t.title.toLowerCase().includes(qLower) &&
        !t.location_name.toLowerCase().includes(qLower) &&
        !t.description.toLowerCase().includes(qLower)
      ) {
        continue;
      }

      const matchingDeps = [];
      for (const d of depsRes.rows) {
        if (d.tour_id !== t.id) continue;
        if (filters.language && d.language !== filters.language) continue;
        if (filters.sameDay && d.starts_at.toISOString().slice(0, 10) !== todayStr) continue;
        const redisSeats = await this.redis.get(seatKey(d.id));
        matchingDeps.push({
          id: d.id,
          tourId: d.tour_id,
          guideId: d.guide_id,
          guideName: d.guide_name,
          startsAt: d.starts_at.toISOString(),
          endsAt: d.ends_at.toISOString(),
          language: d.language,
          capacity: d.capacity,
          seatsRemaining: redisSeats !== null ? Number(redisSeats) : d.seats_remaining,
          status: d.status,
          pickupStatus: d.pickup_status,
          guideArrivedAt: d.guide_arrived_at ? d.guide_arrived_at.toISOString() : null,
          missingGuideAlerted: d.missing_guide_alerted,
        });
      }

      if ((filters.language || filters.sameDay) && matchingDeps.length === 0) continue;

      summaries.push({
        id: t.id,
        slug: t.slug,
        title: t.title,
        description: t.description,
        category: t.category,
        locationName: t.location_name,
        pickupPointName: t.pickup_point_name,
        pickupLat: t.pickup_lat,
        pickupLng: t.pickup_lng,
        languages: t.languages,
        priceInr: t.price_inr,
        durationMins: t.duration_mins,
        coverPhotoUrl: photoMap.get(t.id) ?? '',
        avgRating: ratingMap.get(t.id) ?? 4.8,
        departures: matchingDeps,
      });
    }

    await this.redis.set(cacheKey, JSON.stringify(summaries), 'EX', 30);
    return { tours: summaries, cacheHit: false };
  }

  async getTourDetail(tourId: string) {
    const { tours } = await this.listTours({});
    const tour = tours.find((t) => t.id === tourId);
    if (!tour) throw new NotFoundException('Tour not found');
    const photos = await this.mongoDb.collection('tour_photos').find({ tourId }).toArray();
    const reviews = await this.mongoDb
      .collection('reviews')
      .find({ tourId })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();
    return { ...tour, photos, reviews };
  }

  private async invalidateCatalogCache(): Promise<void> {
    const keys = await this.redis.keys('cache:tours:*');
    if (keys.length > 0) await this.redis.del(...keys);
  }

  /** F2: upsert Weather Guard fallback preference (execution still needs confirm tap). */
  async setWeatherGuardPreference(params: {
    bookingId: string;
    userId: string;
    role: string;
    fallback: 'RESCHEDULE' | 'REFUND';
    preferredDepartureId?: string;
  }) {
    const { rows } = await this.pool.query<{ id: string; user_id: string; departure_id: string }>(
      'SELECT id, user_id, departure_id FROM bookings WHERE id = $1',
      [params.bookingId],
    );
    const booking = rows[0];
    if (!booking) throw new NotFoundException('Booking not found');
    if (params.role !== 'ADMIN' && booking.user_id !== params.userId) {
      throw new ForbiddenException('Weather Guard preference belongs to the booking owner');
    }
    if (params.preferredDepartureId) {
      const dep = await this.pool.query('SELECT 1 FROM departures WHERE id = $1', [params.preferredDepartureId]);
      if (!dep.rows[0]) throw new BadRequestException('preferredDepartureId does not exist');
    }
    const up = await this.pool.query<{
      booking_id: string;
      user_id: string;
      fallback: string;
      preferred_departure_id: string | null;
      updated_at: Date;
    }>(
      `INSERT INTO weather_guard_preferences (booking_id, user_id, fallback, preferred_departure_id, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (booking_id) DO UPDATE
         SET fallback = EXCLUDED.fallback, preferred_departure_id = EXCLUDED.preferred_departure_id, updated_at = NOW()
       RETURNING booking_id, user_id, fallback, preferred_departure_id, updated_at`,
      [params.bookingId, booking.user_id, params.fallback, params.preferredDepartureId ?? null],
    );
    const r = up.rows[0];
    return {
      bookingId: r.booking_id,
      userId: r.user_id,
      fallback: r.fallback,
      preferredDepartureId: r.preferred_departure_id,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  /** F9: create expiring read-only share link (only token hash is stored). */
  async createShareLink(params: { bookingId: string; userId: string; role: string; expiresInMinutes?: number }) {
    const { rows } = await this.pool.query<{ id: string; user_id: string; departure_id: string }>(
      'SELECT id, user_id, departure_id FROM bookings WHERE id = $1',
      [params.bookingId],
    );
    const booking = rows[0];
    if (!booking) throw new NotFoundException('Booking not found');
    if (params.role !== 'ADMIN' && booking.user_id !== params.userId) {
      throw new ForbiddenException('Share links belong to the booking owner');
    }
    const minutes = Math.min(1440, Math.max(5, Math.floor(params.expiresInMinutes ?? 240)));
    const token = randomBytes(24).toString('base64url');
    const tokenHash = hashShareToken(token);
    const ins = await this.pool.query<{ expires_at: Date }>(
      'INSERT INTO share_links (id, booking_id, token_hash, expires_at) VALUES ($1,$2,$3,NOW() + ($4 || \' minutes\')::interval) RETURNING expires_at',
      [randomUUID(), params.bookingId, tokenHash, String(minutes)],
    );
    const base = (process.env.SHARE_BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
    return {
      shareToken: token,
      bookingId: params.bookingId,
      departureId: booking.departure_id,
      expiresAt: new Date(ins.rows[0].expires_at).toISOString(),
      url: `${base}/share/${token}`,
    };
  }

  /** F9: public read-only pickup status by token (zero PII). */
  async getShareStatus(token: string) {
    const tokenHash = hashShareToken(token);
    const { rows } = await this.pool.query<{
      expires_at: Date;
      revoked_at: Date | null;
      departure_id: string;
      starts_at: Date;
      pickup_status: string;
      tour_id: string;
      title: string;
      pickup_point_name: string;
      pickup_lat: number;
      pickup_lng: number;
    }>(
      `SELECT sl.expires_at, sl.revoked_at, d.id AS departure_id, d.starts_at, d.pickup_status,
              t.id AS tour_id, t.title, t.pickup_point_name, t.pickup_lat, t.pickup_lng
       FROM share_links sl
       JOIN bookings b ON b.id = sl.booking_id
       JOIN departures d ON d.id = b.departure_id
       JOIN tours t ON t.id = d.tour_id
       WHERE sl.token_hash = $1`,
      [tokenHash],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException('Share link not found');
    if (r.revoked_at || new Date(r.expires_at) < new Date()) {
      throw new GoneException('SHARE_LINK_EXPIRED');
    }
    let guideStatus: string = r.pickup_status;
    let etaMinutes: number | null = null;
    try {
      const trackingUrl = process.env.TRACKING_OPS_URL ?? 'http://tracking-ops:3002';
      const res = await fetch(`${trackingUrl}/internal/departures/${r.departure_id}/pickup`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const snap = (await res.json()) as { pickupStatus?: string; etaMinutes?: number | null };
        if (snap.pickupStatus) guideStatus = snap.pickupStatus;
        etaMinutes = snap.etaMinutes ?? null;
      }
    } catch {
      /* fall back to departure row */
    }
    const statusLabel =
      guideStatus === 'ARRIVED'
        ? 'Guide arrived at pickup point'
        : guideStatus === 'EN_ROUTE'
          ? etaMinutes !== null
            ? `Guide en route — pickup in about ${etaMinutes} minutes`
            : 'Guide en route to pickup'
          : 'Guide has not started yet';
    return {
      departureId: r.departure_id,
      tourTitle: r.title,
      startsAt: new Date(r.starts_at).toISOString(),
      guideStatus,
      pickupPoint: {
        id: r.tour_id,
        name: r.pickup_point_name,
        lat: r.pickup_lat,
        lng: r.pickup_lng,
      },
      etaMinutes,
      statusLabel,
      expiresAt: new Date(r.expires_at).toISOString(),
    };
  }

  /** F11: read user voice preferences (masked phone only). */
  async getUserVoicePreferences(userId: string) {
    const { rows } = await this.pool.query<{
      voice_call_consent: boolean;
      phone_masked: string | null;
      preferred_language: string;
      consent_at: Date | null;
      updated_at: Date;
    }>('SELECT voice_call_consent, phone_masked, preferred_language, consent_at, updated_at FROM user_voice_preferences WHERE user_id = $1', [
      userId,
    ]);
    const r = rows[0];
    return {
      userId,
      voiceCallConsent: r?.voice_call_consent ?? false,
      phoneE164Masked: r?.phone_masked ?? null,
      preferredLanguage: r?.preferred_language ?? 'en',
      consentAt: r?.consent_at ? new Date(r.consent_at).toISOString() : null,
      updatedAt: r ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    };
  }

  /** F11: upsert voice consent + phone (encrypted) + language for a user. */
  async upsertUserVoicePreference(params: {
    userId: string;
    voiceCallConsent: boolean;
    phoneE164?: string | null;
    preferredLanguage?: string;
  }) {
    const existing = await this.pool.query<{
      phone_e164_encrypted: string | null;
      phone_masked: string | null;
      preferred_language: string;
      consent_at: Date | null;
    }>('SELECT phone_e164_encrypted, phone_masked, preferred_language, consent_at FROM user_voice_preferences WHERE user_id = $1', [
      params.userId,
    ]);
    const prev = existing.rows[0];
    const encrypted = params.phoneE164
      ? encryptPhoneE164(params.phoneE164, process.env.PHONE_ENCRYPTION_KEY)
      : (prev?.phone_e164_encrypted ?? null);
    const masked = params.phoneE164 ? maskPhoneE164(params.phoneE164) : (prev?.phone_masked ?? null);
    const language = params.preferredLanguage ?? prev?.preferred_language ?? 'en';
    const consentAt = params.voiceCallConsent ? new Date() : (prev?.consent_at ?? null);
    await this.pool.query(
      `INSERT INTO user_voice_preferences (user_id, phone_e164_encrypted, phone_masked, voice_call_consent, consent_at, preferred_language, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         phone_e164_encrypted = EXCLUDED.phone_e164_encrypted,
         phone_masked = EXCLUDED.phone_masked,
         voice_call_consent = EXCLUDED.voice_call_consent,
         consent_at = EXCLUDED.consent_at,
         preferred_language = EXCLUDED.preferred_language,
         updated_at = NOW()`,
      [params.userId, encrypted, masked, params.voiceCallConsent, consentAt ? new Date(consentAt).toISOString() : null, language],
    );
    return this.getUserVoicePreferences(params.userId);
  }

  private waitlistEntryShape(r: {
    id: string;
    departure_id: string;
    user_id: string;
    seats: number;
    status: string;
    position: number | null;
    created_at: Date;
  }) {
    return {
      id: r.id,
      departureId: r.departure_id,
      userId: r.user_id,
      seats: r.seats,
      status: r.status,
      position: r.position,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  private waitlistOfferShape(r: {
    id: string;
    entry_id: string;
    departure_id: string;
    seats: number;
    status: string;
    expires_at: Date;
    created_at: Date;
  }) {
    return {
      id: r.id,
      entryId: r.entry_id,
      departureId: r.departure_id,
      seats: r.seats,
      status: r.status,
      expiresAt: new Date(r.expires_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  /** F6: offer freed seats to the oldest fitting WAITING entry (emits waitlist.offer.created). */
  async offerNextSeats(departureId: string) {
    const depRes = await this.pool.query<{ seats_remaining: number }>(
      'SELECT seats_remaining FROM departures WHERE id = $1',
      [departureId],
    );
    const available = depRes.rows[0]?.seats_remaining ?? 0;
    if (available <= 0) return null;
    const cand = await this.pool.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      status: string;
      position: number | null;
      created_at: Date;
    }>(
      `SELECT id, departure_id, user_id, seats, status, position, created_at
       FROM waitlist_entries
       WHERE departure_id = $1 AND status = 'WAITING' AND seats <= $2
       ORDER BY created_at ASC LIMIT 1`,
      [departureId, available],
    );
    const entry = cand.rows[0];
    if (!entry) return null;
    const offerId = randomUUID();
    const ins = await this.pool.query<{
      id: string;
      entry_id: string;
      departure_id: string;
      seats: number;
      status: string;
      expires_at: Date;
      created_at: Date;
    }>(
      `INSERT INTO waitlist_offers (id, entry_id, departure_id, seats, status, expires_at)
       VALUES ($1,$2,$3,$4,'PENDING', NOW() + INTERVAL '30 minutes') RETURNING *`,
      [offerId, entry.id, departureId, entry.seats],
    );
    await this.pool.query(`UPDATE waitlist_entries SET status = 'OFFERED', updated_at = NOW() WHERE id = $1`, [entry.id]);
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('waitlist.offer.created', 'catalog-booking', departureId, {
          offerId,
          entryId: entry.id,
          departureId,
          seats: entry.seats,
          expiresAt: new Date(ins.rows[0].expires_at).toISOString(),
        }),
      );
    } finally {
      emitClient.release();
    }
    return this.waitlistOfferShape(ins.rows[0]);
  }

  /** F6: join waitlist when the departure cannot seat the party. */
  async joinWaitlist(params: { userId: string; departureId: string; seats: number }) {
    const depRes = await this.pool.query<{ id: string; seats_remaining: number }>(
      'SELECT id, seats_remaining FROM departures WHERE id = $1',
      [params.departureId],
    );
    const dep = depRes.rows[0];
    if (!dep) throw new NotFoundException('Departure not found');
    if (dep.seats_remaining >= params.seats) {
      throw new ConflictException('Departure has seats available; book directly');
    }
    const existing = await this.pool.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      status: string;
      position: number | null;
      created_at: Date;
    }>(
      `SELECT id, departure_id, user_id, seats, status, position, created_at FROM waitlist_entries
       WHERE departure_id = $1 AND user_id = $2 AND status IN ('WAITING','OFFERED') ORDER BY created_at ASC LIMIT 1`,
      [params.departureId, params.userId],
    );
    if (existing.rows[0]) return this.waitlistEntryShape(existing.rows[0]);
    const ahead = await this.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM waitlist_entries
       WHERE departure_id = $1 AND status IN ('WAITING','OFFERED')`,
      [params.departureId],
    );
    const position = Number(ahead.rows[0]?.n ?? '0') + 1;
    const ins = await this.pool.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      status: string;
      position: number | null;
      created_at: Date;
    }>(
      `INSERT INTO waitlist_entries (id, departure_id, user_id, seats, status, position)
       VALUES ($1,$2,$3,$4,'WAITING',$5) RETURNING *`,
      [randomUUID(), params.departureId, params.userId, params.seats, position],
    );
    return this.waitlistEntryShape(ins.rows[0]);
  }

  private async expireOfferAndRequeue(offer: { id: string; entry_id: string; departure_id: string }) {
    await this.pool.query(`UPDATE waitlist_offers SET status = 'EXPIRED' WHERE id = $1 AND status = 'PENDING'`, [offer.id]);
    await this.pool.query(`UPDATE waitlist_entries SET status = 'WAITING', updated_at = NOW() WHERE id = $1`, [offer.entry_id]);
    await this.offerNextSeats(offer.departure_id).catch(() => undefined);
  }

  /** F6: leave waitlist (owner/admin). */
  async leaveWaitlist(params: { entryId: string; userId: string; role: string }) {
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      status: string;
      position: number | null;
      created_at: Date;
    }>('SELECT * FROM waitlist_entries WHERE id = $1', [params.entryId]);
    const entry = rows[0];
    if (!entry) throw new NotFoundException('Waitlist entry not found');
    if (params.role !== 'ADMIN' && entry.user_id !== params.userId) {
      throw new ForbiddenException('Waitlist entry belongs to another user');
    }
    if (entry.status === 'WAITING' || entry.status === 'OFFERED') {
      await this.pool.query(`UPDATE waitlist_offers SET status = 'EXPIRED' WHERE entry_id = $1 AND status = 'PENDING'`, [entry.id]);
      const upd = await this.pool.query<{
        id: string;
        departure_id: string;
        user_id: string;
        seats: number;
        status: string;
        position: number | null;
        created_at: Date;
      }>(
        `UPDATE waitlist_entries SET status = 'LEFT', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [entry.id],
      );
      await this.offerNextSeats(entry.departure_id).catch(() => undefined);
      return this.waitlistEntryShape(upd.rows[0]);
    }
    return this.waitlistEntryShape(entry);
  }

  /** F6: my pending offers (lazily expires stale offers and re-queues). */
  async listMyWaitlistOffers(userId: string) {
    const stale = await this.pool.query<{ id: string; entry_id: string; departure_id: string }>(
      `SELECT id, entry_id, departure_id FROM waitlist_offers
       WHERE status = 'PENDING' AND expires_at < NOW() ORDER BY expires_at ASC LIMIT 20`,
    );
    for (const o of stale.rows) await this.expireOfferAndRequeue(o).catch(() => undefined);
    const { rows } = await this.pool.query<{
      id: string;
      entry_id: string;
      departure_id: string;
      seats: number;
      status: string;
      expires_at: Date;
      created_at: Date;
    }>(
      `SELECT o.id, o.entry_id, o.departure_id, o.seats, o.status, o.expires_at, o.created_at
       FROM waitlist_offers o JOIN waitlist_entries e ON e.id = o.entry_id
       WHERE e.user_id = $1 AND o.status = 'PENDING' ORDER BY o.expires_at ASC`,
      [userId],
    );
    return rows.map((r) => this.waitlistOfferShape(r));
  }

  private async loadOfferForUser(offerId: string, userId: string, role: string) {
    const { rows } = await this.pool.query<{
      id: string;
      entry_id: string;
      departure_id: string;
      seats: number;
      status: string;
      expires_at: Date;
      created_at: Date;
      entry_user_id: string;
    }>(
      `SELECT o.id, o.entry_id, o.departure_id, o.seats, o.status, o.expires_at, o.created_at, e.user_id AS entry_user_id
       FROM waitlist_offers o JOIN waitlist_entries e ON e.id = o.entry_id WHERE o.id = $1`,
      [offerId],
    );
    const offer = rows[0];
    if (!offer) throw new NotFoundException('Waitlist offer not found');
    if (role !== 'ADMIN' && offer.entry_user_id !== userId) {
      throw new ForbiddenException('Offer belongs to another user');
    }
    return offer;
  }

  /** F6: accept offer → creates booking via normal flow; emits waitlist.offer.accepted. */
  async acceptWaitlistOffer(params: { offerId: string; userId: string; role: string; idempotencyKey: string }) {
    const offer = await this.loadOfferForUser(params.offerId, params.userId, params.role);
    if (offer.status === 'ACCEPTED') return this.waitlistOfferShape(offer);
    if (offer.status !== 'PENDING' || new Date(offer.expires_at) < new Date()) {
      await this.expireOfferAndRequeue(offer).catch(() => undefined);
      throw new ConflictException('Offer is no longer available');
    }
    try {
      await this.createBooking({
        userId: offer.entry_user_id,
        departureId: offer.departure_id,
        seats: offer.seats,
        paymentMethod: 'MOCK_UPI',
        idempotencyKey: params.idempotencyKey,
      });
    } catch (err) {
      await this.expireOfferAndRequeue(offer).catch(() => undefined);
      throw err;
    }
    await this.pool.query(`UPDATE waitlist_offers SET status = 'ACCEPTED' WHERE id = $1`, [offer.id]);
    await this.pool.query(`UPDATE waitlist_entries SET status = 'ACCEPTED', updated_at = NOW() WHERE id = $1`, [offer.entry_id]);
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('waitlist.offer.accepted', 'catalog-booking', offer.departure_id, {
          offerId: offer.id,
          entryId: offer.entry_id,
          departureId: offer.departure_id,
          acceptedAt: new Date().toISOString(),
        }),
      );
    } finally {
      emitClient.release();
    }
    return this.waitlistOfferShape({ ...offer, status: 'ACCEPTED' });
  }

  /** F6: decline offer → entry returns to WAITING, next in queue is offered. */
  async declineWaitlistOffer(params: { offerId: string; userId: string; role: string }) {
    const offer = await this.loadOfferForUser(params.offerId, params.userId, params.role);
    if (offer.status !== 'PENDING') return this.waitlistOfferShape(offer);
    await this.pool.query(`UPDATE waitlist_offers SET status = 'DECLINED' WHERE id = $1`, [offer.id]);
    await this.pool.query(`UPDATE waitlist_entries SET status = 'WAITING', updated_at = NOW() WHERE id = $1`, [offer.entry_id]);
    await this.offerNextSeats(offer.departure_id).catch(() => undefined);
    return this.waitlistOfferShape({ ...offer, status: 'DECLINED' });
  }

  /** F6: Recovery Dashboard aggregates (DB snapshots; demo-seeded numbers labelled in UI). */
  async getRecoveryMetrics() {
    const cancelled = await this.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM departures WHERE status = 'CANCELLED'`,
    );
    const issued = await this.pool.query<{ s: string }>(
      `SELECT COALESCE(sum(amount_inr),0)::bigint::text AS s FROM refunds`,
    );
    const accepted = await this.pool.query<{ seats: string; value: string }>(
      `SELECT COALESCE(sum(o.seats),0)::bigint::text AS seats, COALESCE(sum(o.seats * t.price_inr),0)::bigint::text AS value
       FROM waitlist_offers o JOIN departures d ON d.id = o.departure_id JOIN tours t ON t.id = d.tour_id
       WHERE o.status = 'ACCEPTED'`,
    );
    const rebooked = await this.pool.query<{ s: string }>(
      `SELECT COALESCE(sum(seats),0)::bigint::text AS s FROM bookings WHERE status = 'RESCHEDULED'`,
    );
    const num = (v: string | undefined): number => {
      const n = Number(v ?? '0');
      return Number.isFinite(n) ? n : 0;
    };
    const avoided = num(accepted.rows[0]?.value);
    const issuedInr = num(issued.rows[0]?.s);
    const retained = avoided + issuedInr === 0 ? 100 : Math.round((avoided / (avoided + issuedInr)) * 1000) / 10;
    const entries = await this.pool.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      status: string;
      position: number | null;
      created_at: Date;
    }>(
      `SELECT id, departure_id, user_id, seats, status, position, created_at FROM waitlist_entries
       WHERE status IN ('WAITING','OFFERED') ORDER BY created_at ASC LIMIT 50`,
    );
    return {
      retainedRevenuePct: retained,
      seatsRefilled: num(accepted.rows[0]?.seats) + num(rebooked.rows[0]?.s),
      refundsAvoidedInr: avoided,
      refundsIssuedInr: issuedInr,
      cancellations: num(cancelled.rows[0]?.n),
      waitlistEntries: entries.rows.map((r) => this.waitlistEntryShape(r)),
      computedAt: new Date().toISOString(),
    };
  }

  private guideReplacementShape(r: {
    id: string;
    departure_id: string;
    guide_id: string;
    guide_name?: string;
    languages?: string[];
    match_score: number;
    reason: string;
    status: string;
    created_at: Date;
  }) {
    return {
      recommendationId: r.id,
      departureId: r.departure_id,
      guideId: r.guide_id,
      guideName: r.guide_name ?? '',
      languages: r.languages ?? [],
      matchScore: Number(r.match_score),
      reason: r.reason,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  /** F7: ranked replacement candidates (computed + persisted once per departure). */
  async listGuideReplacements(departureId: string) {
    const depRes = await this.pool.query<{
      id: string;
      guide_id: string;
      language: string;
      starts_at: Date;
      ends_at: Date;
      guide_arrived_at: Date | null;
      tour_languages: string[];
    }>(
      `SELECT d.id, d.guide_id, d.language, d.starts_at, d.ends_at, d.guide_arrived_at, t.languages AS tour_languages
       FROM departures d JOIN tours t ON t.id = d.tour_id WHERE d.id = $1`,
      [departureId],
    );
    const dep = depRes.rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    const existing = await this.pool.query<{
      id: string;
      departure_id: string;
      guide_id: string;
      guide_name: string;
      languages: string[];
      match_score: number;
      reason: string;
      status: string;
      created_at: Date;
    }>(
      `SELECT r.id, r.departure_id, r.guide_id, u.full_name AS guide_name, g.languages, r.match_score, r.reason, r.status, r.created_at
       FROM guide_replacement_recommendations r
       JOIN guides g ON g.id = r.guide_id JOIN users u ON u.id = g.user_id
       WHERE r.departure_id = $1 AND r.status = 'RECOMMENDED' ORDER BY r.match_score DESC`,
      [departureId],
    );
    if (existing.rows.length > 0) return existing.rows.map((r) => this.guideReplacementShape(r));

    const guides = await this.pool.query<{ id: string; full_name: string; languages: string[] }>(
      `SELECT g.id, u.full_name, g.languages FROM guides g JOIN users u ON u.id = g.user_id WHERE g.id <> $1`,
      [dep.guide_id],
    );
    const scored: Array<{ guideId: string; guideName: string; languages: string[]; score: number; reason: string }> = [];
    for (const g of guides.rows) {
      const overlap = await this.pool.query(
        `SELECT 1 FROM departures WHERE guide_id = $1 AND status NOT IN ('CANCELLED','COMPLETED')
         AND starts_at < $2 AND ends_at > $3 LIMIT 1`,
        [g.id, dep.ends_at.toISOString(), dep.starts_at.toISOString()],
      );
      if (overlap.rows[0]) continue;
      const exp = await this.pool.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM departures WHERE guide_id = $1 AND status = 'COMPLETED'`,
        [g.id],
      );
      const score = scoreGuideReplacement({
        guideLanguages: g.languages,
        departureLanguage: dep.language,
        tourLanguages: dep.tour_languages ?? [],
        completedCount: Number(exp.rows[0]?.n ?? '0'),
      });
      if (score < 30) continue;
      const exact = g.languages.includes(dep.language);
      scored.push({
        guideId: g.id,
        guideName: g.full_name,
        languages: g.languages,
        score,
        reason: exact
          ? `Exact language match (${dep.language}), no overlapping departure`
          : `Overlapping tour languages (${g.languages.join('+')}), no overlapping departure`,
      });
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 5);
    const out = [];
    for (const c of top) {
      const recId = randomUUID();
      const ins = await this.pool.query<{
        id: string;
        departure_id: string;
        guide_id: string;
        match_score: number;
        reason: string;
        status: string;
        created_at: Date;
      }>(
        `INSERT INTO guide_replacement_recommendations (id, departure_id, guide_id, match_score, reason, status)
         VALUES ($1,$2,$3,$4,$5,'RECOMMENDED') RETURNING *`,
        [recId, departureId, c.guideId, c.score, c.reason],
      );
      const emitClient = await this.pool.connect();
      try {
        await insertOutboxEvent(
          emitClient,
          createEventEnvelope('guide.replacement.recommended', 'catalog-booking', departureId, {
            recommendationId: recId,
            departureId,
            guideId: c.guideId,
            matchScore: c.score,
          }),
        );
      } finally {
        emitClient.release();
      }
      out.push(this.guideReplacementShape({ ...ins.rows[0], guide_name: c.guideName, languages: c.languages }));
    }
    return out;
  }

  /** F7: admin approves a replacement (reassigns guide; emits events). */
  async approveGuideReplacement(params: { departureId: string; recommendationId: string; actorId: string; role: string }) {
    if (params.role !== 'ADMIN') throw new ForbiddenException('Only admins approve replacement guides');
    const recRes = await this.pool.query<{
      id: string;
      departure_id: string;
      guide_id: string;
      guide_name: string;
      languages: string[];
      match_score: number;
      reason: string;
      status: string;
      created_at: Date;
    }>(
      `SELECT r.id, r.departure_id, r.guide_id, u.full_name AS guide_name, g.languages, r.match_score, r.reason, r.status, r.created_at
       FROM guide_replacement_recommendations r
       JOIN guides g ON g.id = r.guide_id JOIN users u ON u.id = g.user_id
       WHERE r.id = $1 AND r.departure_id = $2`,
      [params.recommendationId, params.departureId],
    );
    const rec = recRes.rows[0];
    if (!rec) throw new NotFoundException('Guide recommendation not found');
    if (rec.status === 'APPROVED') return this.guideReplacementShape(rec);
    if (rec.status !== 'RECOMMENDED') throw new ConflictException('Recommendation is no longer actionable');
    const depRes = await this.pool.query<{ guide_arrived_at: Date | null }>(
      'SELECT guide_arrived_at FROM departures WHERE id = $1',
      [params.departureId],
    );
    if (depRes.rows[0]?.guide_arrived_at) {
      throw new ConflictException('Guide already arrived; replacement closed');
    }
    await this.pool.query('UPDATE departures SET guide_id = $1 WHERE id = $2', [rec.guide_id, params.departureId]);
    await this.pool.query(
      `UPDATE guide_replacement_recommendations SET status = 'APPROVED', approved_by = $1 WHERE id = $2`,
      [params.actorId || null, rec.id],
    );
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('guide.replacement.approved', 'catalog-booking', params.departureId, {
          recommendationId: rec.id,
          departureId: params.departureId,
          guideId: rec.guide_id,
          approvedBy: params.actorId,
          approvedAt: new Date().toISOString(),
        }),
      );
    } finally {
      emitClient.release();
    }
    return this.guideReplacementShape({ ...rec, status: 'APPROVED' });
  }

  /** F8: sign with Ed25519 when QR_V2_ENABLED=1 and a key is configured; else HMAC v1. */
  private signTicketQr(params: { ticketId: string; departureId: string; expiresAt: Date; nonce: string }): {
    qrPayload: string;
    sig: string;
  } {
    if (process.env.QR_V2_ENABLED === '1' && this.ed25519PrivateKey && this.ed25519PublicKeyPem) {
      const r = signQrPayloadV2(params, this.ed25519PrivateKey, this.qrKeyId);
      return { qrPayload: r.qrPayload, sig: r.signature };
    }
    const r = signQrPayload(params, this.qrSecret);
    return { qrPayload: r.qrPayload, sig: r.hmacSig };
  }

  /** F8: current Ed25519 public key (offline verification material). */
  getPublicKey() {
    if (!this.ed25519PublicKeyPem) {
      throw new HttpException('Ed25519 public key not configured', 503);
    }
    return { publicKeyPem: this.ed25519PublicKeyPem, keyId: this.qrKeyId, algorithm: 'Ed25519' };
  }

  /** F8: offline bundle — assigned-departure manifest + public key + expiry. */
  async getOfflineBundle(params: { userId: string; role: string; guideId?: string; departureId?: string }) {
    if (!this.ed25519PublicKeyPem) {
      throw new HttpException('Ed25519 public key not configured', 503);
    }
    let guideId = params.guideId;
    if (!guideId) {
      const g = await this.pool.query<{ id: string }>('SELECT id FROM guides WHERE user_id = $1', [params.userId]);
      guideId = g.rows[0]?.id;
    }
    if (!guideId) throw new NotFoundException('Guide profile not found for user');
    const deps = await this.pool.query<{
      id: string;
      title: string;
      starts_at: Date;
      tour_id: string;
      pickup_point_name: string;
      pickup_lat: number;
      pickup_lng: number;
    }>(
      `SELECT d.id, t.title, d.starts_at, t.id AS tour_id, t.pickup_point_name, t.pickup_lat, t.pickup_lng
       FROM departures d JOIN tours t ON t.id = d.tour_id
       WHERE d.guide_id = $1 AND d.status = 'SCHEDULED' ${params.departureId ? 'AND d.id = $2' : ''}
       ORDER BY d.starts_at ASC`,
      params.departureId ? [guideId, params.departureId] : [guideId],
    );
    const manifest = [];
    for (const d of deps.rows) {
      const tickets = await this.pool.query<{ ticket_id: string; booking_id: string; seats: number; guest_name: string }>(
        `SELECT tk.id AS ticket_id, b.id AS booking_id, b.seats, u.full_name AS guest_name
         FROM tickets tk JOIN bookings b ON b.id = tk.booking_id JOIN users u ON u.id = b.user_id
         WHERE tk.departure_id = $1 AND tk.status = 'ACTIVE' ORDER BY b.created_at ASC`,
        [d.id],
      );
      manifest.push({
        departureId: d.id,
        tourTitle: d.title,
        startsAt: new Date(d.starts_at).toISOString(),
        pickupPoint: { id: d.tour_id, name: d.pickup_point_name, lat: d.pickup_lat, lng: d.pickup_lng },
        tickets: tickets.rows.map((t) => ({
          ticketId: t.ticket_id,
          bookingId: t.booking_id,
          seats: t.seats,
          guestName: t.guest_name,
        })),
      });
    }
    return {
      guideId,
      expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      publicKeyPem: this.ed25519PublicKeyPem,
      keyId: this.qrKeyId,
      algorithm: 'Ed25519',
      manifest,
    };
  }

  private async mapBookingRow(client: PoolClient | Pool, bookingId: string): Promise<BookingResponse> {
    const { rows } = await client.query<{
      id: string;
      departure_id: string;
      user_id: string;
      seats: number;
      total_inr: number;
      status: BookingResponse['status'];
      tour_title: string;
      starts_at: Date;
      language: LanguageCode;
      pickup_point_name: string;
      departure_status: any;
      ticket_id: string | null;
      nonce: string | null;
      ticket_status: any;
      expires_at: Date | null;
    }>(
      `SELECT b.*, t.title AS tour_title, d.starts_at, d.language, t.pickup_point_name, d.status AS departure_status,
              tk.id AS ticket_id, tk.nonce, tk.status AS ticket_status, tk.expires_at
       FROM bookings b
       JOIN departures d ON d.id = b.departure_id
       JOIN tours t ON t.id = d.tour_id
       LEFT JOIN tickets tk ON tk.booking_id = b.id
       WHERE b.id = $1`,
      [bookingId],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException('Booking not found');
    const ticket =
      r.ticket_id && r.nonce && r.expires_at
        ? {
            ticketId: r.ticket_id,
            departureId: r.departure_id,
            qrPayload: this.signTicketQr({
              ticketId: r.ticket_id,
              departureId: r.departure_id,
              expiresAt: r.expires_at,
              nonce: r.nonce,
            }).qrPayload,
            expiresAt: r.expires_at.toISOString(),
            status: r.ticket_status,
          }
        : null;

    return {
      id: r.id,
      departureId: r.departure_id,
      userId: r.user_id,
      seats: r.seats,
      totalInr: r.total_inr,
      status: r.status,
      tourTitle: r.tour_title,
      startsAt: r.starts_at.toISOString(),
      language: r.language,
      pickupPointName: r.pickup_point_name,
      departureStatus: r.departure_status,
      ticket,
    };
  }

  async listBookings(userId: string, role: string): Promise<BookingResponse[]> {
    const sql =
      role === 'ADMIN'
        ? 'SELECT id FROM bookings ORDER BY created_at DESC'
        : 'SELECT id FROM bookings WHERE user_id = $1 ORDER BY created_at DESC';
    const res = role === 'ADMIN' ? await this.pool.query<{ id: string }>(sql) : await this.pool.query<{ id: string }>(sql, [userId]);
    return Promise.all(res.rows.map((r) => this.mapBookingRow(this.pool, r.id)));
  }

  async createBooking(params: {
    userId: string;
    departureId: string;
    seats: number;
    paymentMethod: 'MOCK_UPI' | 'MOCK_CARD';
    idempotencyKey: string;
    simulatePaymentFailure?: boolean;
    phoneE164?: string;
    preferredLanguage?: string;
    voiceCallConsent?: boolean;
  }): Promise<BookingResponse> {
    if (!params.idempotencyKey) throw new BadRequestException('Idempotency-Key header is required');

    const existing = await this.pool.query<{ id: string }>(
      'SELECT id FROM bookings WHERE idempotency_key = $1',
      [params.idempotencyKey],
    );
    if (existing.rows[0]) {
      return this.mapBookingRow(this.pool, existing.rows[0].id);
    }

    const depRes = await this.pool.query<{
      id: string;
      status: string;
      seats_remaining: number;
      price_inr: number;
      ends_at: Date;
    }>(
      `SELECT d.id, d.status, d.seats_remaining, t.price_inr, d.ends_at
       FROM departures d JOIN tours t ON t.id = d.tour_id
       WHERE d.id = $1`,
      [params.departureId],
    );
    const dep = depRes.rows[0];
    if (!dep) throw new NotFoundException('Departure not found');
    if (dep.status === 'CANCELLED' || dep.status === 'COMPLETED') {
      throw new ConflictException(`Departure is ${dep.status}`);
    }

    await this.redis.setnx(seatKey(params.departureId), String(dep.seats_remaining));
    const lua = await decrementSeatsAtomic(this.redis, params.departureId, params.seats);
    if (!lua.ok) {
      throw new ConflictException('Insufficient seats remaining');
    }

    const bookingId = randomUUID();
    const totalInr = dep.price_inr * params.seats;
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      if (params.simulatePaymentFailure) {
        throw new HttpException('Mock payment declined (simulated)', 402);
      }

      const upd = await client.query<{ seats_remaining: number }>(
        `UPDATE departures
         SET seats_remaining = seats_remaining - $1
         WHERE id = $2 AND seats_remaining >= $1 AND status NOT IN ('CANCELLED','COMPLETED')
         RETURNING seats_remaining`,
        [params.seats, params.departureId],
      );
      if (upd.rowCount === 0) {
        throw new ConflictException('Insufficient seats in relational ledger');
      }

      await client.query(
        `INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key,
           phone_e164_encrypted, voice_call_consent, consent_at, preferred_language)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6, $7, $8, $9, $10)`,
        [
          bookingId,
          params.departureId,
          params.userId,
          params.seats,
          totalInr,
          params.idempotencyKey,
          params.phoneE164 ? encryptPhoneE164(params.phoneE164, process.env.PHONE_ENCRYPTION_KEY) : null,
          params.voiceCallConsent ?? false,
          params.voiceCallConsent ? new Date().toISOString() : null,
          params.preferredLanguage ?? null,
        ],
      );

      const paymentRef = `pay_${randomUUID().slice(0, 8)}`;
      await client.query(
        `INSERT INTO payments (id, booking_id, amount_inr, method, status, idempotency_key)
         VALUES ($1, $2, $3, $4, 'CAPTURED', $5)`,
        [randomUUID(), bookingId, totalInr, params.paymentMethod, `pay-${params.idempotencyKey}`],
      );

      const ticketId = randomUUID();
      const nonce = randomUUID();
      const expiresAt = new Date(dep.ends_at.getTime() + 2 * 3600 * 1000);
      const { sig: hmacSig } = this.signTicketQr({ ticketId, departureId: params.departureId, expiresAt, nonce });

      await client.query(
        `INSERT INTO tickets (id, booking_id, departure_id, nonce, hmac_sig, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6)`,
        [ticketId, bookingId, params.departureId, nonce, hmacSig, expiresAt.toISOString()],
      );

      await insertOutboxEvent(
        client,
        createEventEnvelope('seat.booked', 'catalog-booking', params.departureId, {
          bookingId,
          departureId: params.departureId,
          seatsReserved: params.seats,
          seatsRemaining: upd.rows[0].seats_remaining,
          source: 'WEB',
        }),
      );
      await insertOutboxEvent(
        client,
        createEventEnvelope('booking.confirmed', 'catalog-booking', bookingId, {
          bookingId,
          departureId: params.departureId,
          userId: params.userId,
          ticketId,
          seats: params.seats,
          totalInr,
          paymentRef,
        }),
      );

      await client.query('COMMIT');
      await this.invalidateCatalogCache();
      return this.mapBookingRow(this.pool, bookingId);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      await compensateSeatsAtomic(this.redis, params.departureId, params.seats);
      throw err;
    } finally {
      client.release();
    }
  }

  async findAlternatives(bookingId: string): Promise<AlternativeDeparture[]> {
    const bRes = await this.pool.query<{
      seats: number;
      tour_id: string;
      category: TourCategory;
      location_name: string;
      starts_at: Date;
      language: LanguageCode;
      departure_id: string;
    }>(
      `SELECT b.seats, b.departure_id, t.id AS tour_id, t.category, t.location_name, d.starts_at, d.language
       FROM bookings b
       JOIN departures d ON d.id = b.departure_id
       JOIN tours t ON t.id = d.tour_id
       WHERE b.id = $1`,
      [bookingId],
    );
    const origin = bRes.rows[0];
    if (!origin) throw new NotFoundException('Booking not found');

    const candRes = await this.pool.query<{
      departure_id: string;
      tour_id: string;
      tour_title: string;
      category: TourCategory;
      location_name: string;
      starts_at: Date;
      language: LanguageCode;
      seats_remaining: number;
      price_inr: number;
    }>(
      `SELECT d.id AS departure_id, t.id AS tour_id, t.title AS tour_title, t.category, t.location_name,
              d.starts_at, d.language, d.seats_remaining, t.price_inr
       FROM departures d
       JOIN tours t ON t.id = d.tour_id
       WHERE d.id <> $1 AND d.status = 'SCHEDULED' AND d.seats_remaining >= $2`,
      [origin.departure_id, origin.seats],
    );

    return rankAlternativeDepartures(
      {
        tourId: origin.tour_id,
        category: origin.category,
        locationName: origin.location_name,
        startsAt: origin.starts_at,
        language: origin.language,
      },
      candRes.rows.map((r) => ({
        departureId: r.departure_id,
        tourId: r.tour_id,
        tourTitle: r.tour_title,
        category: r.category,
        locationName: r.location_name,
        startsAt: r.starts_at,
        language: r.language,
        seatsRemaining: r.seats_remaining,
        priceInr: r.price_inr,
      })),
      origin.seats,
    );
  }

  async rebookOrRefund(params: {
    bookingId: string;
    userId: string;
    role: string;
    choice: 'REBOOK' | 'REFUND';
    targetDepartureId?: string;
    idempotencyKey: string;
  }) {
    const existingRefund = await this.pool.query<{ booking_id: string }>(
      'SELECT booking_id FROM refunds WHERE idempotency_key = $1',
      [params.idempotencyKey],
    );
    if (existingRefund.rows[0]) {
      return this.mapBookingRow(this.pool, existingRefund.rows[0].booking_id);
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const bRes = await client.query<{
        id: string;
        user_id: string;
        seats: number;
        total_inr: number;
        status: string;
        departure_id: string;
      }>('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [params.bookingId]);
      const booking = bRes.rows[0];
      if (!booking) throw new NotFoundException('Booking not found');
      if (params.role !== 'ADMIN' && booking.user_id !== params.userId) {
        throw new BadRequestException('Booking belongs to another user');
      }

      if (params.choice === 'REFUND') {
        if (booking.status === 'REFUNDED') {
          await client.query('COMMIT');
          return this.mapBookingRow(this.pool, booking.id);
        }
        await client.query(`UPDATE bookings SET status = 'REFUNDED' WHERE id = $1`, [booking.id]);
        await client.query(`UPDATE tickets SET status = 'REVOKED' WHERE booking_id = $1`, [booking.id]);
        await client.query(
          `INSERT INTO refunds (id, booking_id, amount_inr, reason, status, idempotency_key)
           VALUES ($1, $2, $3, 'Traveller one-tap refund after weather disruption', 'COMPLETED', $4)`,
          [randomUUID(), booking.id, booking.total_inr, params.idempotencyKey],
        );
        // F6: refunded seats return to the pool (previously leaked) for waitlist offers.
        await client.query(
          `UPDATE departures SET seats_remaining = LEAST(capacity, seats_remaining + $1) WHERE id = $2`,
          [booking.seats, booking.departure_id],
        );
        await insertOutboxEvent(
          client,
          createEventEnvelope('booking.cancelled', 'catalog-booking', booking.id, {
            bookingId: booking.id,
            departureId: booking.departure_id,
            reason: 'Traveller one-tap refund after weather disruption',
            refundInr: booking.total_inr,
          }),
        );
        await client.query('COMMIT');
        await compensateSeatsAtomic(this.redis, booking.departure_id, booking.seats).catch(() => undefined);
        await this.offerNextSeats(booking.departure_id).catch(() => undefined);
        return this.mapBookingRow(this.pool, booking.id);
      }

      if (!params.targetDepartureId) {
        throw new BadRequestException('targetDepartureId is required for REBOOK');
      }

      const lua = await decrementSeatsAtomic(this.redis, params.targetDepartureId, booking.seats);
      if (!lua.ok) throw new ConflictException('Alternative departure is full');

      const depUpd = await client.query<{ ends_at: Date; price_inr: number; seats_remaining: number }>(
        `UPDATE departures d SET seats_remaining = seats_remaining - $1
         FROM tours t
         WHERE d.id = $2 AND d.tour_id = t.id AND d.status = 'SCHEDULED' AND d.seats_remaining >= $1
         RETURNING d.ends_at, t.price_inr, d.seats_remaining`,
        [booking.seats, params.targetDepartureId],
      );
      if (depUpd.rowCount === 0) {
        await compensateSeatsAtomic(this.redis, params.targetDepartureId, booking.seats);
        throw new ConflictException('Alternative departure unavailable');
      }

      await client.query(`UPDATE bookings SET status = 'RESCHEDULED' WHERE id = $1`, [booking.id]);
      await client.query(`UPDATE tickets SET status = 'REVOKED' WHERE booking_id = $1`, [booking.id]);
      // F6: freed seats on the original departure return to the pool.
      await client.query(
        `UPDATE departures SET seats_remaining = LEAST(capacity, seats_remaining + $1) WHERE id = $2`,
        [booking.seats, booking.departure_id],
      );

      const newBookingId = randomUUID();
      const newTicketId = randomUUID();
      const nonce = randomUUID();
      const expiresAt = new Date(depUpd.rows[0].ends_at.getTime() + 2 * 3600 * 1000);
      const { sig: hmacSig } = this.signTicketQr({
        ticketId: newTicketId,
        departureId: params.targetDepartureId,
        expiresAt,
        nonce,
      });

      await client.query(
        `INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, idempotency_key, rescheduled_from_booking_id)
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6, $7)`,
        [newBookingId, params.targetDepartureId, booking.user_id, booking.seats, booking.total_inr, params.idempotencyKey, booking.id],
      );
      await client.query(
        `INSERT INTO tickets (id, booking_id, departure_id, nonce, hmac_sig, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6)`,
        [newTicketId, newBookingId, params.targetDepartureId, nonce, hmacSig, expiresAt.toISOString()],
      );
      await insertOutboxEvent(
        client,
        createEventEnvelope('booking.confirmed', 'catalog-booking', newBookingId, {
          bookingId: newBookingId,
          departureId: params.targetDepartureId,
          userId: booking.user_id,
          ticketId: newTicketId,
          seats: booking.seats,
          totalInr: booking.total_inr,
          paymentRef: `rebook-${booking.id.slice(0, 8)}`,
        }),
      );

      await client.query('COMMIT');
      await compensateSeatsAtomic(this.redis, booking.departure_id, booking.seats).catch(() => undefined);
      await this.offerNextSeats(booking.departure_id).catch(() => undefined);
      await this.invalidateCatalogCache();
      return this.mapBookingRow(this.pool, newBookingId);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
}
