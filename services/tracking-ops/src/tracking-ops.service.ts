import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import { MongoClient, type Db } from 'mongodb';
import type { Pool } from 'pg';
import {
  type CheckinOutcome,
  type PickupSnapshot,
  type RouteWaypoint,
} from '@excursions/shared-types';
import {
  OutboxRelay,
  StructuredLogger,
  createEventEnvelope,
  createPgPool,
  decryptPhoneE164,
  derivePublicKeyPem,
  ed25519KeyId,
  insertOutboxEvent,
  maskPhoneE164,
  normalizePem,
  verifyEd25519Signature,
  verifyQrPayload,
  verifyQrPayloadV2,
} from '@excursions/observability';

interface ActiveSim {
  departureId: string;
  waypoints: RouteWaypoint[];
  stepIndex: number;
}

interface SailState {
  departureId: string;
  points: Array<{ lat: number; lng: number }>;
  cum: number[];
  totalM: number;
  stops: Array<{ id: string; label: string; kind: string; lat: number; lng: number; distanceAlongM: number }>;
  startedAtMs: number;
  pausedAccumMs: number;
  pausedAtMs: number | null;
  speedMps: number;
  phase: string;
  arrivedTicks: number;
}

/** Distance-along-route helpers (parity with tools/gps-simulator interpolation). */
export function buildCumulativeDistances(points: Array<{ lat: number; lng: number }>): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const p1 = (a.lat * Math.PI) / 180;
    const p2 = (b.lat * Math.PI) / 180;
    const dp = ((b.lat - a.lat) * Math.PI) / 180;
    const dl = ((b.lng - a.lng) * Math.PI) / 180;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    cum.push(cum[i - 1] + 2 * 6371000 * Math.asin(Math.sqrt(h)));
  }
  return cum;
}

export function pointAtDistance(
  points: Array<{ lat: number; lng: number }>,
  cum: number[],
  distM: number,
): { lat: number; lng: number; bearingDeg: number } {
  const total = cum[cum.length - 1] ?? 0;
  const target = Math.min(Math.max(0, distM), total);
  for (let i = 1; i < points.length; i += 1) {
    if (target <= cum[i] || i === points.length - 1) {
      const a = points[i - 1];
      const b = points[i];
      const seg = cum[i] - cum[i - 1];
      const f = seg === 0 ? 0 : Math.min(1, Math.max(0, (target - cum[i - 1]) / seg));
      const y = Math.sin(((b.lng - a.lng) * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180);
      const x =
        Math.cos((a.lat * Math.PI) / 180) * Math.sin((b.lat * Math.PI) / 180) -
        Math.sin((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.cos(((b.lng - a.lng) * Math.PI) / 180);
      return {
        lat: a.lat + (b.lat - a.lat) * f,
        lng: a.lng + (b.lng - a.lng) * f,
        bearingDeg: (Math.atan2(y, x) * 180) / Math.PI,
      };
    }
  }
  const last = points[points.length - 1];
  return { lat: last.lat, lng: last.lng, bearingDeg: 0 };
}

/** F11 deterministic MOCK dial outcome by (bookingId, attempt) hash. */
export function mockCallOutcome(
  bookingId: string,
  attempt: number,
): { status: 'ANSWERED' | 'NO_ANSWER' | 'FAILED'; response: 'COMING' | 'NEED_MORE_TIME' | 'NONE' } {
  const byte = createHash('sha256').update(`${bookingId}:${attempt}`).digest()[0];
  if (byte >= 245) return { status: 'FAILED', response: 'NONE' };
  if (byte < 110) return { status: 'ANSWERED', response: byte < 70 ? 'COMING' : 'NEED_MORE_TIME' };
  return { status: 'NO_ANSWER', response: 'NONE' };
}

@Injectable()
export class TrackingOpsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new StructuredLogger('tracking-ops');
  private readonly pool: Pool = createPgPool();
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  private readonly mongoClient = new MongoClient(process.env.MONGO_URI ?? 'mongodb://localhost:27017/excursions_nosql');
  private mongoDb!: Db;
  private readonly outboxRelay = new OutboxRelay(this.pool, this.logger, 'tracking-ops-outbox');
  private readonly qrSecret = process.env.QR_HMAC_SECRET ?? 'change_me_qr_hmac_secret_at_least_32_chars';
  private readonly ed25519PublicKeyPem: string | undefined = (() => {
    const pub = normalizePem(process.env.QR_ED25519_PUBLIC_KEY_PEM);
    if (pub) return pub;
    const priv = normalizePem(process.env.QR_ED25519_PRIVATE_KEY_PEM);
    return priv ? derivePublicKeyPem(priv) : undefined;
  })();
  private readonly qrKeyId = this.ed25519PublicKeyPem ? ed25519KeyId(this.ed25519PublicKeyPem) : '';
  private readonly activeSims = new Map<string, ActiveSim>();
  private simTimer: NodeJS.Timeout | null = null;
  private alertTimer: NodeJS.Timeout | null = null;

  async onModuleInit(): Promise<void> {
    await this.mongoClient.connect();
    this.mongoDb = this.mongoClient.db('excursions_nosql');
    await this.ensureVoiceCancellationSchema();
    await this.outboxRelay.start();
    // 3-second GPS simulator tick
    this.simTimer = setInterval(() => void this.tickSimulators(), 3000);
    // Check missing-guide 30-min alerts every 5 seconds
    this.alertTimer = setInterval(() => void this.scanMissingGuides(), 5000);
  }

  private async ensureVoiceCancellationSchema(): Promise<void> {
    try {
      await this.pool.query(`
        ALTER TABLE voice_campaigns ADD COLUMN IF NOT EXISTS campaign_kind TEXT NOT NULL DEFAULT 'ARRIVAL';
        ALTER TABLE voice_campaigns ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
        ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_trigger_reason_check;
        ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_trigger_reason_check
          CHECK (trigger_reason IN ('ETA', 'GEOFENCE', 'MANUAL', 'WEATHER_UNCLEAR'));
        ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_campaign_kind_check;
        ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_campaign_kind_check
          CHECK (campaign_kind IN ('ARRIVAL', 'WEATHER_CANCELLATION'));
        ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_departure_id_stop_id_key;
        ALTER TABLE voice_campaigns DROP CONSTRAINT IF EXISTS voice_campaigns_departure_stop_kind_key;
        ALTER TABLE voice_campaigns ADD CONSTRAINT voice_campaigns_departure_stop_kind_key
          UNIQUE (departure_id, stop_id, campaign_kind);
        ALTER TABLE admin_alerts DROP CONSTRAINT IF EXISTS admin_alerts_alert_type_check;
        ALTER TABLE admin_alerts ADD CONSTRAINT admin_alerts_alert_type_check
          CHECK (alert_type IN ('MISSING_GUIDE_30M', 'WEATHER_RISK', 'LEGACY_DEAD_LETTER', 'VOICE_RESPONSE', 'WEATHER_MASS_CALL'));
        INSERT INTO voice_templates (id, language, key, text, version) VALUES
          ('22222222-2222-4222-8222-222222222211', 'en', 'weather_cancellation', 'Important TideWatch weather notice: Hello {{firstName}}, your {{tour}} trip has been cancelled due to unclear and unsafe weather ({{reason}}). Open your TideWatch pass to reschedule or claim a full refund in one tap. Press 1 to confirm you heard this notice, or 2 to request callback help.', 1),
          ('22222222-2222-4222-8222-222222222212', 'ml', 'weather_cancellation', 'പ്രധാന TideWatch കാലാവസ്ഥാ അറിയിപ്പ്: നമസ്കാരം {{firstName}}, അനിശ്ചിതവും സുരക്ഷിതമല്ലാത്തതുമായ കാലാവസ്ഥ ({{reason}}) കാരണം നിങ്ങളുടെ {{tour}} യാത്ര റദ്ദാക്കിയിരിക്കുന്നു. മറ്റൊരു സമയത്തേക്ക് മാറ്റാനോ റീഫണ്ടിനോ TideWatch തുറക്കുക. സ്ഥിരീകരിക്കാൻ 1 അമർത്തുക, സഹായത്തിനായി 2 അമർത്തുക.', 1),
          ('22222222-2222-4222-8222-222222222213', 'hi', 'weather_cancellation', 'महत्वपूर्ण TideWatch मौसम सूचना: नमस्ते {{firstName}}, अनिश्चित और असुरक्षित मौसम ({{reason}}) के कारण आपकी {{tour}} यात्रा रद्द कर दी गई है। रीशेड्यूल या तुरंत रिफंड के लिए TideWatch खोलें। पुष्टि के लिए 1 दबाएँ, सहायता के लिए 2 दबाएँ।', 1),
          ('22222222-2222-4222-8222-222222222214', 'fr', 'weather_cancellation', 'Avis météo TideWatch important : Bonjour {{firstName}}, votre excursion {{tour}} est annulée en raison d''une météo incertaine ({{reason}}). Ouvrez TideWatch pour reprogrammer ou obtenir un remboursement immédiat. Tapez 1 pour confirmer, 2 pour demander de l''aide.', 1)
        ON CONFLICT (language, key, version) DO NOTHING;
      `);
    } catch {
      // Safe when DB pool is mocked in unit tests or read-only
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.simTimer) clearInterval(this.simTimer);
    if (this.alertTimer) clearInterval(this.alertTimer);
    await this.outboxRelay.stop();
    await this.redis.quit();
    await this.mongoClient.close();
    await this.pool.end();
  }

  /**
   * Prometheus exposition (DB-derived gauges on scrape; pattern follows
   * legacy-sync metricsText). Dashboard contract: infra/monitoring/README.md.
   */
  async metricsText(): Promise<string> {
    const gpsTotal = await this.mongoDb.collection('gps_logs').countDocuments();
    const checkins = await this.pool.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM checkins WHERE outcome = 'VALID'",
    );
    const alerts = await this.pool.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM admin_alerts WHERE alert_type = 'MISSING_GUIDE_30M'",
    );
    const num = (v: string | undefined): number => {
      const n = Number(v ?? '0');
      return Number.isFinite(n) ? n : 0;
    };
    const voiceLines: string[] = [];
    try {
      const byStatus = await this.pool.query<{ status: string; n: string }>(
        'SELECT status, count(*)::text AS n FROM voice_calls GROUP BY status',
      );
      voiceLines.push('# HELP excursions_voice_calls_total Voice calls by status (DB snapshot).');
      voiceLines.push('# TYPE excursions_voice_calls_total gauge');
      for (const r of byStatus.rows) {
        voiceLines.push(`excursions_voice_calls_total{status="${r.status.toLowerCase()}"} ${num(r.n)}`);
      }
      const byResp = await this.pool.query<{ response: string; n: string }>(
        `SELECT response, count(*)::text AS n FROM voice_calls WHERE response <> 'NONE' GROUP BY response`,
      );
      voiceLines.push('# HELP excursions_voice_responses_total Guest keypad responses (DB snapshot).');
      voiceLines.push('# TYPE excursions_voice_responses_total gauge');
      for (const r of byResp.rows) {
        voiceLines.push(`excursions_voice_responses_total{response="${r.response.toLowerCase()}"} ${num(r.n)}`);
      }
      const sms = await this.pool.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM voice_calls WHERE status IN ('NO_ANSWER','FAILED') AND attempts >= 3`,
      );
      voiceLines.push('# HELP excursions_voice_sms_fallbacks_total Calls exhausted to SMS/push fallback (DB snapshot).');
      voiceLines.push('# TYPE excursions_voice_sms_fallbacks_total gauge');
      voiceLines.push(`excursions_voice_sms_fallbacks_total ${num(sms.rows[0]?.n)}`);
      const dur = await this.pool.query<{ s: string }>(
        `SELECT COALESCE(EXTRACT(EPOCH FROM (completed_at - started_at)),0)::text AS s
         FROM voice_campaigns WHERE status = 'COMPLETED' ORDER BY completed_at DESC LIMIT 1`,
      );
      voiceLines.push('# HELP excursions_voice_campaign_duration_seconds Duration of latest completed campaign.');
      voiceLines.push('# TYPE excursions_voice_campaign_duration_seconds gauge');
      voiceLines.push(`excursions_voice_campaign_duration_seconds ${num(dur.rows[0]?.s)}`);
      const avg = await this.pool.query<{ s: string }>(
        `SELECT COALESCE(AVG(duration_seconds),0)::text AS s FROM voice_calls WHERE status = 'ANSWERED' AND duration_seconds IS NOT NULL`,
      );
      voiceLines.push('# HELP excursions_voice_avg_time_to_answer_seconds Average answered-call duration (provider-reported).');
      voiceLines.push('# TYPE excursions_voice_avg_time_to_answer_seconds gauge');
      voiceLines.push(`excursions_voice_avg_time_to_answer_seconds ${num(avg.rows[0]?.s)}`);
    } catch {
      voiceLines.push(
        'excursions_voice_calls_total{status="answered"} 0',
        'excursions_voice_sms_fallbacks_total 0',
        'excursions_voice_campaign_duration_seconds 0',
      );
    }
    return [
      ...voiceLines,
      '# HELP excursions_gps_updates_total GPS breadcrumbs stored (Mongo gps_logs).',
      '# TYPE excursions_gps_updates_total gauge',
      `excursions_gps_updates_total ${gpsTotal}`,
      '# HELP excursions_guide_checkins_total Successful guide QR check-ins.',
      '# TYPE excursions_guide_checkins_total gauge',
      `excursions_guide_checkins_total ${num(checkins.rows[0]?.n)}`,
      '# HELP excursions_missing_guide_alerts_total Missing-guide 30m alerts emitted.',
      '# TYPE excursions_missing_guide_alerts_total gauge',
      `excursions_missing_guide_alerts_total ${num(alerts.rows[0]?.n)}`,
      '# HELP excursions_service_up 1 when this scrape succeeded.',
      '# TYPE excursions_service_up gauge',
      'excursions_service_up 1',
      '',
    ].join('\n');
  }

  async health() {
    await this.pool.query('SELECT 1');
    await this.redis.ping();
    return { status: 'ok', service: 'tracking-ops' };
  }

  async startPickupSimulation(departureId: string) {
    const { rows } = await this.pool.query<{
      id: string;
      status: string;
      pickup_status: string;
      route_waypoints: RouteWaypoint[];
    }>('SELECT id, status, pickup_status, route_waypoints FROM departures WHERE id = $1', [departureId]);
    const dep = rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    const waypoints = dep.route_waypoints?.length ? dep.route_waypoints : [{ lat: 9.4901, lng: 76.3264, label: 'Start' }];
    this.activeSims.set(departureId, { departureId, waypoints, stepIndex: 0 });
    await this.emitGpsPoint(departureId, waypoints[0], 'EN_ROUTE', 28, Math.max(2, (waypoints.length - 1) * 3));
    return { started: true, departureId, waypointsCount: waypoints.length };
  }

  async markPickupArrived(departureId: string) {
    this.activeSims.delete(departureId);
    const { rows } = await this.pool.query<{
      id: string;
      guide_id: string;
      pickup_lat: number;
      pickup_lng: number;
      route_waypoints: RouteWaypoint[];
    }>(
      `SELECT d.id, d.guide_id, t.pickup_lat, t.pickup_lng, d.route_waypoints
       FROM departures d JOIN tours t ON t.id = d.tour_id WHERE d.id = $1`,
      [departureId],
    );
    const dep = rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    const finalWp = dep.route_waypoints?.at(-1) ?? {
      lat: dep.pickup_lat,
      lng: dep.pickup_lng,
      label: 'Pickup Point',
    };
    await this.emitGpsPoint(departureId, finalWp, 'ARRIVED', 0, 0);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE departures
         SET pickup_status = 'ARRIVED', status = 'BOARDING', guide_arrived_at = COALESCE(guide_arrived_at, NOW())
         WHERE id = $1`,
        [departureId],
      );
      await insertOutboxEvent(
        client,
        createEventEnvelope('guide.arrived', 'tracking-ops', departureId, {
          departureId,
          guideId: dep.guide_id,
          arrivedAt: new Date().toISOString(),
          lat: finalWp.lat,
          lng: finalWp.lng,
        }),
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return this.getPickupSnapshot(departureId);
  }

  private async tickSimulators(): Promise<void> {
    for (const [depId, sim] of this.activeSims.entries()) {
      sim.stepIndex += 1;
      if (sim.stepIndex >= sim.waypoints.length - 1) {
        await this.markPickupArrived(depId).catch(() => undefined);
      } else {
        const wp = sim.waypoints[sim.stepIndex];
        const eta = (sim.waypoints.length - 1 - sim.stepIndex) * 3;
        await this.emitGpsPoint(depId, wp, 'EN_ROUTE', 24, eta).catch(() => undefined);
      }
    }
  }

  private async emitGpsPoint(
    departureId: string,
    wp: RouteWaypoint,
    pickupStatus: 'EN_ROUTE' | 'ARRIVED',
    speedKmh: number,
    etaMinutes: number,
    extras?: { headingDeg?: number; progressPct?: number; tripPhase?: string },
  ): Promise<void> {
    const reportedAt = new Date().toISOString();
    const payload = {
      departureId,
      lat: wp.lat,
      lng: wp.lng,
      pickupStatus,
      speedKmh,
      headingDeg: extras?.headingDeg ?? 62,
      etaMinutes,
      reportedAt,
      ...(extras?.progressPct !== undefined ? { progressPct: extras.progressPct } : {}),
      ...(extras?.tripPhase !== undefined ? { tripPhase: extras.tripPhase } : {}),
    };

    await this.mongoDb.collection('gps_logs').insertOne({ ...payload, recordedAt: new Date(reportedAt) });
    await this.redis.set(`pickup:latest:${departureId}`, JSON.stringify(payload), 'EX', 86400);
    await this.redis.publish(`sse:pickup:${departureId}`, JSON.stringify(payload));

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const prev = await client.query<{ status: string; pickup_status: string }>(
        'SELECT status, pickup_status FROM departures WHERE id = $1',
        [departureId],
      );
      const prevRow = prev.rows[0];
      if (prevRow && prevRow.pickup_status !== pickupStatus) {
        const nextDepStatus = pickupStatus === 'ARRIVED' ? 'BOARDING' : 'EN_ROUTE';
        await client.query(
          'UPDATE departures SET pickup_status = $1, status = CASE WHEN status = \'CANCELLED\' THEN status ELSE $2 END WHERE id = $3',
          [pickupStatus, nextDepStatus, departureId],
        );
        await insertOutboxEvent(
          client,
          createEventEnvelope('tour.status.changed', 'tracking-ops', departureId, {
            departureId,
            previousStatus: prevRow.status,
            newStatus: nextDepStatus,
            pickupStatus,
            changedBy: 'tracking-ops-gps',
          }),
        );
      }
      await insertOutboxEvent(
        client,
        createEventEnvelope('pickup.location.updated', 'tracking-ops', departureId, payload),
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  }

  async getPickupSnapshot(departureId: string): Promise<PickupSnapshot> {
    const { rows } = await this.pool.query<{
      id: string;
      pickup_status: PickupSnapshot['pickupStatus'];
      guide_arrived_at: Date | null;
      pickup_lat: number;
      pickup_lng: number;
      pickup_point_name: string;
      route_waypoints: RouteWaypoint[];
    }>(
      `SELECT d.id, d.pickup_status, d.guide_arrived_at, t.pickup_lat, t.pickup_lng, t.pickup_point_name, d.route_waypoints
       FROM departures d JOIN tours t ON t.id = d.tour_id WHERE d.id = $1`,
      [departureId],
    );
    const dep = rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    const latestRaw = await this.redis.get(`pickup:latest:${departureId}`);
    const latest = latestRaw ? (JSON.parse(latestRaw) as any) : null;

    return {
      departureId: dep.id,
      pickupStatus: dep.pickup_status,
      pickupPoint: { lat: dep.pickup_lat, lng: dep.pickup_lng, label: dep.pickup_point_name },
      lastReportedLocation: latest
        ? {
            lat: latest.lat,
            lng: latest.lng,
            headingDeg: latest.headingDeg,
            speedKmh: latest.speedKmh,
            reportedAt: latest.reportedAt,
          }
        : null,
      confirmedArrivalAt: dep.guide_arrived_at ? dep.guide_arrived_at.toISOString() : null,
      etaMinutes: latest ? latest.etaMinutes : null,
      routeWaypoints: dep.route_waypoints ?? [],
      updatedAt: latest?.reportedAt ?? new Date().toISOString(),
    };
  }

  async listGuideDepartures(userId: string, role: string) {
    const sql =
      role === 'ADMIN'
        ? `SELECT d.*, t.title AS tour_title, t.pickup_point_name, u.full_name AS guide_name
           FROM departures d
           JOIN tours t ON t.id = d.tour_id
           JOIN guides g ON g.id = d.guide_id
           JOIN users u ON u.id = g.user_id
           ORDER BY d.starts_at ASC`
        : `SELECT d.*, t.title AS tour_title, t.pickup_point_name, u.full_name AS guide_name
           FROM departures d
           JOIN tours t ON t.id = d.tour_id
           JOIN guides g ON g.id = d.guide_id
           JOIN users u ON u.id = g.user_id
           WHERE g.user_id = $1
           ORDER BY d.starts_at ASC`;
    const deps = role === 'ADMIN' ? await this.pool.query(sql) : await this.pool.query(sql, [userId]);

    const enriched = await Promise.all(
      deps.rows.map(async (d) => {
        const manifest = await this.pool.query(
          `SELECT b.id AS booking_id, u.full_name AS guest_name, b.seats, b.status AS booking_status,
                  tk.id AS ticket_id, tk.status AS ticket_status
           FROM bookings b
           JOIN users u ON u.id = b.user_id
           LEFT JOIN tickets tk ON tk.booking_id = b.id
           WHERE b.departure_id = $1 AND b.status IN ('CONFIRMED','CHECKED_IN')
           ORDER BY b.created_at ASC`,
          [d.id],
        );
        return { ...d, manifest: manifest.rows };
      }),
    );
    return enriched;
  }

  /** F8: dispatch v2 Ed25519 vs v1 HMAC verification by payload version. */
  private verifyAnyQr(
    qrPayload: string,
    expectedDepartureId: string,
  ):
    | { valid: true; parsed: { t: string; d?: string; exp?: number; n?: string } }
    | {
        valid: false;
        reason: 'INVALID_SIGNATURE' | 'EXPIRED' | 'WRONG_DEPARTURE';
        parsed?: { t: string; d?: string; exp?: number; n?: string };
      } {
    try {
      const peek = JSON.parse(Buffer.from(qrPayload, 'base64url').toString('utf8')) as { v?: number };
      if (peek?.v === 2) {
        if (!this.ed25519PublicKeyPem) return { valid: false, reason: 'INVALID_SIGNATURE' as const };
        return verifyQrPayloadV2(qrPayload, expectedDepartureId, this.ed25519PublicKeyPem);
      }
    } catch {
      /* fall through to v1 path (will fail closed there) */
    }
    return verifyQrPayload(qrPayload, expectedDepartureId, this.qrSecret);
  }

  /**
   * F8: batch-sync offline queued check-ins (idempotent per ticket).
   * Server re-verifies Ed25519 signature against DB ticket fields, then
   * applies single-use transition transactionally. Emits checkin.synced.
   */
  async syncOfflineCheckins(params: {
    deviceId: string;
    userId: string;
    role: string;
    entries: Array<{ ticketId: string; departureId: string; checkedInAt: string; kid: string; signature: string }>;
  }) {
    const guideRes = await this.pool.query<{ id: string }>('SELECT id FROM guides WHERE user_id = $1', [params.userId]);
    const fallbackGuide = await this.pool.query<{ id: string }>('SELECT id FROM guides LIMIT 1');
    const guideId = guideRes.rows[0]?.id ?? fallbackGuide.rows[0]?.id;
    const results: Array<{ ticketId: string; outcome: string; message?: string }> = [];
    let accepted = 0;
    let duplicate = 0;
    let invalid = 0;
    for (const entry of params.entries) {
      const outcome = await this.processSyncEntry(entry, guideId, params.deviceId);
      results.push(outcome);
      if (outcome.outcome === 'ACCEPTED') accepted += 1;
      else if (outcome.outcome === 'DUPLICATE') duplicate += 1;
      else invalid += 1;
    }
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('checkin.synced', 'tracking-ops', params.deviceId, {
          deviceId: params.deviceId,
          acceptedCount: accepted,
          duplicateCount: duplicate,
          invalidCount: invalid,
          syncedAt: new Date().toISOString(),
        }),
      );
    } finally {
      emitClient.release();
    }
    return { results, syncedAt: new Date().toISOString() };
  }

  private async processSyncEntry(
    entry: { ticketId: string; departureId: string; checkedInAt: string; kid: string; signature: string },
    guideId: string | undefined,
    deviceId: string,
  ): Promise<{ ticketId: string; outcome: string; message?: string }> {
    const logOutcome = async (outcome: string, message?: string) => {
      await this.pool
        .query(
          `INSERT INTO offline_checkin_queue_log (id, device_id, ticket_id, departure_id, kid, outcome, device_checked_in_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [randomUUID(), deviceId, entry.ticketId, entry.departureId, entry.kid, outcome, entry.checkedInAt || null],
        )
        .catch(() => undefined);
      return { ticketId: entry.ticketId, outcome, ...(message ? { message } : {}) };
    };
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      nonce: string;
      status: string;
      expires_at: Date;
      booking_id: string;
      dep_status: string;
    }>(
      `SELECT tk.id, tk.departure_id, tk.nonce, tk.status, tk.expires_at, tk.booking_id, d.status AS dep_status
       FROM tickets tk JOIN bookings b ON b.id = tk.booking_id JOIN departures d ON d.id = tk.departure_id
       WHERE tk.id = $1`,
      [entry.ticketId],
    );
    const ticket = rows[0];
    if (!ticket) return logOutcome('UNKNOWN_TICKET', 'ticket not found');
    if (!this.ed25519PublicKeyPem || entry.kid !== this.qrKeyId) {
      return logOutcome('INVALID_SIGNATURE', 'unknown kid or Ed25519 not configured');
    }
    if (ticket.departure_id !== entry.departureId) {
      return logOutcome('INVALID_SIGNATURE', 'departure mismatch');
    }
    const expSec = Math.floor(new Date(ticket.expires_at).getTime() / 1000);
    const msg = `${entry.ticketId}.${ticket.departure_id}.${expSec}.${ticket.nonce}.${entry.kid}`;
    if (!verifyEd25519Signature(msg, entry.signature, this.ed25519PublicKeyPem)) {
      return logOutcome('INVALID_SIGNATURE', 'Ed25519 verification failed');
    }
    if (ticket.dep_status === 'CANCELLED') {
      return logOutcome('INVALID_SIGNATURE', 'departure cancelled');
    }
    if (ticket.status === 'USED') return logOutcome('DUPLICATE', 'ticket already checked in');
    if (new Date(ticket.expires_at) < new Date()) return logOutcome('EXPIRED', 'ticket expired');

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE tickets SET status = 'USED' WHERE id = $1 AND status = 'ACTIVE'`,
        [ticket.id],
      );
      if ((upd.rowCount ?? 0) === 0) {
        await client.query('ROLLBACK');
        return logOutcome('DUPLICATE', 'ticket already checked in');
      }
      await client.query(`UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1`, [ticket.booking_id]);
      if (guideId) {
        await client.query(
          `INSERT INTO checkins (id, ticket_id, departure_id, guide_id, outcome)
           VALUES ($1,$2,$3,$4,'VALID')`,
          [randomUUID(), ticket.id, ticket.departure_id, guideId],
        );
      }
      await client.query(
        `INSERT INTO offline_checkin_queue_log (id, device_id, ticket_id, departure_id, kid, outcome, device_checked_in_at)
         VALUES ($1,$2,$3,$4,$5,'ACCEPTED',$6)`,
        [randomUUID(), deviceId, entry.ticketId, entry.departureId, entry.kid, entry.checkedInAt || null],
      );
      await insertOutboxEvent(
        client,
        createEventEnvelope('ticket.checked_in', 'tracking-ops', ticket.id, {
          ticketId: ticket.id,
          departureId: ticket.departure_id,
          bookingId: ticket.booking_id,
          guideId: guideId ?? '',
          checkedInAt: entry.checkedInAt,
        }),
      );
      await client.query('COMMIT');
      return { ticketId: entry.ticketId, outcome: 'ACCEPTED' };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async verifyCheckin(params: {
    departureId: string;
    qrPayload: string;
    actorUserId: string;
  }): Promise<{ result: CheckinOutcome; ticketId: string | null; seats: number | null; checkedInAt: string | null }> {
    const verification = this.verifyAnyQr(params.qrPayload, params.departureId);
    const guideRes = await this.pool.query<{ id: string }>('SELECT id FROM guides WHERE user_id = $1', [params.actorUserId]);
    const fallbackGuide = await this.pool.query<{ id: string }>('SELECT id FROM guides LIMIT 1');
    const guideId = guideRes.rows[0]?.id ?? fallbackGuide.rows[0]?.id;

    if (!verification.valid) {
      if (guideId) {
        await this.pool.query(
          `INSERT INTO checkins (id, ticket_id, departure_id, guide_id, outcome)
           VALUES ($1, NULL, $2, $3, $4)`,
          [randomUUID(), params.departureId, guideId, verification.reason],
        );
      }
      return { result: verification.reason, ticketId: verification.parsed?.t ?? null, seats: null, checkedInAt: null };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const tkRes = await client.query<{
        id: string;
        booking_id: string;
        departure_id: string;
        status: string;
        seats: number;
        dep_status: string;
      }>(
        `SELECT tk.id, tk.booking_id, tk.departure_id, tk.status, b.seats, d.status AS dep_status
         FROM tickets tk
         JOIN bookings b ON b.id = tk.booking_id
         JOIN departures d ON d.id = tk.departure_id
         WHERE tk.id = $1 AND tk.nonce = $2
         FOR UPDATE OF tk`,
        [verification.parsed.t, verification.parsed.n],
      );
      const tk = tkRes.rows[0];
      let outcome: CheckinOutcome = 'VALID';
      let checkedInAt: string | null = null;

      if (!tk) {
        outcome = 'INVALID_SIGNATURE';
      } else if (tk.dep_status === 'CANCELLED') {
        outcome = 'CANCELLED_DEPARTURE';
      } else if (tk.departure_id !== params.departureId) {
        outcome = 'WRONG_DEPARTURE';
      } else if (tk.status === 'USED') {
        outcome = 'ALREADY_USED';
      } else if (tk.status !== 'ACTIVE') {
        outcome = 'EXPIRED';
      } else {
        await client.query(`UPDATE tickets SET status = 'USED' WHERE id = $1`, [tk.id]);
        await client.query(`UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1`, [tk.booking_id]);
        checkedInAt = new Date().toISOString();
        await insertOutboxEvent(
          client,
          createEventEnvelope('ticket.checked_in', 'tracking-ops', tk.id, {
            ticketId: tk.id,
            departureId: tk.departure_id,
            bookingId: tk.booking_id,
            guideId: guideId ?? params.actorUserId,
            checkedInAt,
          }),
        );
      }

      if (guideId) {
        await client.query(
          `INSERT INTO checkins (id, ticket_id, departure_id, guide_id, outcome)
           VALUES ($1, $2, $3, $4, $5)`,
          [randomUUID(), tk?.id ?? null, params.departureId, guideId, outcome],
        );
      }
      await client.query(
        `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, metadata)
         VALUES ($1, $2, 'GUIDE', 'QR_CHECKIN_VERIFY', 'TICKET', $3, $4::jsonb)`,
        [randomUUID(), params.actorUserId, verification.parsed.t, JSON.stringify({ outcome, departureId: params.departureId })],
      );
      await client.query('COMMIT');
      return { result: outcome, ticketId: verification.parsed.t, seats: tk?.seats ?? null, checkedInAt };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  private voiceTriggerMinutes(): number {
    return Number(process.env.VOICE_ARRIVAL_TRIGGER_MINUTES || 5);
  }

  private voiceTriggerMetres(): number {
    return Number(process.env.VOICE_ARRIVAL_TRIGGER_METRES || 500);
  }

  private async loadRouteForDeparture(departureId: string) {
    const { rows } = await this.pool.query<{
      route_id: string;
      geojson: { type: string; coordinates: Array<[number, number]> };
      total_distance_m: number;
    }>(
      `SELECT r.id AS route_id, r.geojson, r.total_distance_m
       FROM routes r
       WHERE r.departure_id = $1
          OR r.tour_id = (SELECT tour_id FROM departures WHERE id = $1)
       ORDER BY (r.departure_id IS NOT NULL) DESC LIMIT 1`,
      [departureId],
    );
    const route = rows[0];
    if (!route) return null;
    const stopsRes = await this.pool.query<{
      id: string;
      label: string;
      kind: string;
      lat: number;
      lng: number;
      distance_along_m: number;
    }>(`SELECT id, name AS label, kind, lat, lng, distance_along_m FROM route_stops WHERE route_id = $1 ORDER BY position ASC`, [
      route.route_id,
    ]);
    return {
      routeId: route.route_id,
      geojson: route.geojson,
      totalDistanceM: Number(route.total_distance_m),
      stops: stopsRes.rows.map((s) => ({
        id: s.id,
        label: s.label,
        kind: s.kind,
        lat: Number(s.lat),
        lng: Number(s.lng),
        distanceAlongM: Number(s.distance_along_m),
      })),
    };
  }

  /** F10: route geometry + stops for a departure. */
  async getRoute(departureId: string) {
    const route = await this.loadRouteForDeparture(departureId);
    if (!route) throw new NotFoundException('Route not found for departure');
    return { departureId, routeId: route.routeId, geojson: route.geojson, totalDistanceM: route.totalDistanceM, stops: route.stops };
  }

  /** F10: live trip snapshot (synthesizes BOARDING before first sail tick). */
  async getTrip(departureId: string) {
    const { rows } = await this.pool.query<{
      phase: string;
      progress_pct: number;
      distance_remaining_m: number;
      current_stop_id: string | null;
      boat_lat: number | null;
      boat_lng: number | null;
      bearing_deg: number | null;
      speed_mps: number | null;
      updated_at: Date;
    }>('SELECT phase, progress_pct, distance_remaining_m, current_stop_id, boat_lat, boat_lng, bearing_deg, speed_mps, updated_at FROM trip_progress WHERE departure_id = $1', [
      departureId,
    ]);
    const r = rows[0];
    if (r) {
      const remaining = Number(r.distance_remaining_m);
      const speed = Number(r.speed_mps ?? 0);
      return {
        departureId,
        phase: r.phase,
        progressPct: Number(r.progress_pct),
        etaSeconds: speed > 0 ? Math.round(remaining / speed) : 0,
        distanceRemainingM: remaining,
        currentStopId: r.current_stop_id,
        boatPosition: { lat: Number(r.boat_lat ?? 0), lng: Number(r.boat_lng ?? 0), bearingDeg: Number(r.bearing_deg ?? 0) },
        updatedAt: new Date(r.updated_at).toISOString(),
      };
    }
    const route = await this.loadRouteForDeparture(departureId);
    if (!route) throw new NotFoundException('Route not found for departure');
    const first = route.geojson.coordinates[0] as [number, number];
    const second = (route.geojson.coordinates[1] ?? first) as [number, number];
    const p = pointAtDistance(
      route.geojson.coordinates.map(([lng, lat]) => ({ lat, lng })),
      buildCumulativeDistances(route.geojson.coordinates.map(([lng, lat]) => ({ lat, lng }))),
      0,
    );
    void second;
    return {
      departureId,
      phase: 'BOARDING',
      progressPct: 0,
      etaSeconds: Math.round(route.totalDistanceM / 6),
      distanceRemainingM: route.totalDistanceM,
      currentStopId: route.stops[0]?.id ?? null,
      boatPosition: { lat: first[1], lng: first[0], bearingDeg: Math.round(((p.bearingDeg % 360) + 360) % 360) },
      updatedAt: new Date().toISOString(),
    };
  }

  private sailStates = new Map<string, SailState>();
  private sailTimer: NodeJS.Timeout | null = null;

  /** F10 demo sail: start/adjust/pause/resume route-following trip. */
  async startSail(params: { departureId: string; speed?: number; action?: string }) {
    const existing = this.sailStates.get(params.departureId);
    if (params.action === 'pause') {
      if (!existing) throw new NotFoundException('No active sail to pause');
      if (!existing.pausedAtMs) existing.pausedAtMs = Date.now();
      return { started: false, departureId: params.departureId, phase: existing.phase };
    }
    if (params.action === 'resume') {
      if (!existing) throw new NotFoundException('No active sail to resume');
      if (existing.pausedAtMs) {
        existing.pausedAccumMs += Date.now() - existing.pausedAtMs;
        existing.pausedAtMs = null;
      }
      return { started: true, departureId: params.departureId, phase: existing.phase };
    }
    const multiplier = Math.max(1, Number(params.speed ?? 10));
    if (existing) {
      existing.speedMps = 6 * multiplier;
      if (existing.pausedAtMs) {
        existing.pausedAccumMs += Date.now() - existing.pausedAtMs;
        existing.pausedAtMs = null;
      }
      return { started: true, departureId: params.departureId, phase: existing.phase };
    }
    const route = await this.loadRouteForDeparture(params.departureId);
    if (!route) throw new NotFoundException('Route not found for departure');
    const points = route.geojson.coordinates.map(([lng, lat]) => ({ lat, lng }));
    const state: SailState = {
      departureId: params.departureId,
      points,
      cum: buildCumulativeDistances(points),
      totalM: route.totalDistanceM,
      stops: route.stops,
      startedAtMs: Date.now(),
      pausedAccumMs: 0,
      pausedAtMs: null,
      speedMps: 6 * multiplier,
      phase: 'BOARDING',
      arrivedTicks: 0,
    };
    this.sailStates.set(params.departureId, state);
    if (!this.sailTimer) {
      this.sailTimer = setInterval(() => void this.tickSails().catch(() => undefined), 1000);
    }
    await this.tickSailState(state);
    return { started: true, departureId: params.departureId, phase: state.phase };
  }

  private async tickSails(): Promise<void> {
    for (const state of [...this.sailStates.values()]) {
      if (state.pausedAtMs) continue;
      await this.tickSailState(state).catch(() => undefined);
    }
  }

  private async tickSailState(st: SailState): Promise<void> {
    const elapsed = Math.max(0, (Date.now() - st.startedAtMs - st.pausedAccumMs) / 1000);
    const dist = Math.min(st.totalM, elapsed * st.speedMps);
    const pos = pointAtDistance(st.points, st.cum, dist);
    const nextStop = st.stops.find((s) => s.distanceAlongM > dist + 0.01);
    const distToNext = nextStop ? nextStop.distanceAlongM - dist : 0;
    const etaToNext = st.speedMps > 0 ? distToNext / st.speedMps : 0;
    let phase: string;
    if (dist >= st.totalM) {
      st.arrivedTicks += 1;
      phase = st.arrivedTicks >= 2 ? 'COMPLETED' : 'ARRIVED';
    } else if (dist <= 0) {
      phase = 'BOARDING';
    } else if (nextStop && (distToNext <= this.voiceTriggerMetres() || etaToNext <= this.voiceTriggerMinutes() * 60)) {
      phase = 'APPROACHING';
    } else {
      phase = 'CRUISING';
    }
    const progressPct = st.totalM > 0 ? Math.round((dist / st.totalM) * 1000) / 10 : 100;
    const remaining = Math.max(0, st.totalM - dist);
    const bearing = Math.round(((pos.bearingDeg % 360) + 360) % 360);
    await this.emitGpsPoint(
      st.departureId,
      { lat: pos.lat, lng: pos.lng, label: 'route' },
      phase === 'ARRIVED' || phase === 'COMPLETED' ? 'ARRIVED' : 'EN_ROUTE',
      Math.round(st.speedMps * 3.6),
      Math.round(remaining / st.speedMps / 60),
      { headingDeg: bearing, progressPct, tripPhase: phase },
    );
    await this.pool.query(
      `INSERT INTO trip_progress (departure_id, phase, progress_pct, distance_remaining_m, current_stop_id, boat_lat, boat_lng, bearing_deg, speed_mps, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
       ON CONFLICT (departure_id) DO UPDATE SET
         phase = EXCLUDED.phase, progress_pct = EXCLUDED.progress_pct,
         distance_remaining_m = EXCLUDED.distance_remaining_m, current_stop_id = EXCLUDED.current_stop_id,
         boat_lat = EXCLUDED.boat_lat, boat_lng = EXCLUDED.boat_lng,
         bearing_deg = EXCLUDED.bearing_deg, speed_mps = EXCLUDED.speed_mps, updated_at = NOW()`,
      [st.departureId, phase, progressPct, remaining, nextStop?.id ?? null, pos.lat, pos.lng, bearing, st.speedMps],
    );
    if (phase !== st.phase) {
      const prevPhase = st.phase;
      st.phase = phase;
      const emitClient = await this.pool.connect();
      try {
        await insertOutboxEvent(
          emitClient,
          createEventEnvelope('trip.phase.changed', 'tracking-ops', st.departureId, {
            departureId: st.departureId,
            previousPhase: prevPhase,
            phase,
            progressPct,
          }),
        );
        if (phase === 'APPROACHING' && nextStop) {
          await insertOutboxEvent(
            emitClient,
            createEventEnvelope('boat.approaching', 'tracking-ops', st.departureId, {
              departureId: st.departureId,
              stopId: nextStop.id,
              etaSeconds: Math.round(etaToNext),
              distanceRemainingM: Math.round(distToNext * 10) / 10,
            }),
          );
        }
      } finally {
        emitClient.release();
      }
      if (phase === 'APPROACHING' && nextStop) {
        void this.startArrivalCampaign(
          st.departureId,
          nextStop.id,
          etaToNext <= this.voiceTriggerMinutes() * 60 ? 'ETA' : 'GEOFENCE',
        ).catch(() => undefined);
      }
    }
    if (phase === 'COMPLETED') this.sailStates.delete(st.departureId);
  }

  async advanceDemoClockAndScan(minutes: number) {
    const newOffset = await this.redis.incrby('demo:clock_offset_mins', minutes);
    const alerts = await this.scanMissingGuides();
    return { demoClockOffsetMins: newOffset, triggeredAlerts: alerts };
  }

  async scanMissingGuides() {
    const offsetMins = Number((await this.redis.get('demo:clock_offset_mins')) ?? '0');
    const virtualNow = new Date(Date.now() + offsetMins * 60 * 1000);
    const threshold = new Date(virtualNow.getTime() + 30 * 60 * 1000);

    const { rows } = await this.pool.query<{ id: string; title: string; starts_at: Date }>(
      `SELECT d.id, t.title, d.starts_at
       FROM departures d JOIN tours t ON t.id = d.tour_id
       WHERE d.status = 'SCHEDULED'
         AND d.guide_arrived_at IS NULL
         AND d.missing_guide_alerted = FALSE
         AND d.starts_at <= $1`,
      [threshold.toISOString()],
    );

    const created = [];
    for (const dep of rows) {
      const alertId = randomUUID();
      const message = `No guide check-in recorded within 30 mins of start for "${dep.title}" (starts ${dep.starts_at.toISOString()}).`;
      await this.pool.query(
        `INSERT INTO admin_alerts (id, departure_id, alert_type, severity, message)
         VALUES ($1, $2, 'MISSING_GUIDE_30M', 'CRITICAL', $3)`,
        [alertId, dep.id, message],
      );
      await this.pool.query('UPDATE departures SET missing_guide_alerted = TRUE WHERE id = $1', [dep.id]);
      await this.pool.query(
        `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, metadata)
         VALUES ($1, NULL, 'SYSTEM', 'MISSING_GUIDE_30M_ALERT', 'DEPARTURE', $2, $3::jsonb)`,
        [randomUUID(), dep.id, JSON.stringify({ offsetMins, message })],
      );
      const emitClient = await this.pool.connect();
      try {
        await insertOutboxEvent(
          emitClient,
          createEventEnvelope('alert.missing_guide', 'tracking-ops', dep.id, {
            departureId: dep.id,
            tourTitle: dep.title,
            startsAt: dep.starts_at.toISOString(),
            alertedAt: new Date().toISOString(),
          }),
        );
      } finally {
        emitClient.release();
      }
      created.push({ alertId, departureId: dep.id, message });
    }
    return created;
  }

  private voiceConfig() {
    return {
      triggerMinutes: Number(process.env.VOICE_ARRIVAL_TRIGGER_MINUTES || 5),
      triggerMetres: Number(process.env.VOICE_ARRIVAL_TRIGGER_METRES || 500),
      maxConcurrent: Math.max(1, Number(process.env.VOICE_MAX_CONCURRENT_CALLS || 5)),
      maxRetries: Math.min(2, Math.max(0, Number(process.env.VOICE_MAX_RETRIES || 2))),
      quietStart: process.env.VOICE_QUIET_START || '21:00',
      quietEnd: process.env.VOICE_QUIET_END || '07:00',
      perCampaignCap: Math.max(1, Number(process.env.VOICE_PER_CAMPAIGN_CALL_CAP || 200)),
      dailyCap: Math.max(1, Number(process.env.VOICE_DAILY_CALL_CAP || 1000)),
    };
  }

  private minutesOfDay(d: Date): number {
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }

  private parseHHMM(s: string): number {
    const [h, m] = s.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private inQuietWindow(now: Date): boolean {
    const { quietStart, quietEnd } = this.voiceConfig();
    const start = this.parseHHMM(quietStart);
    const end = this.parseHHMM(quietEnd);
    const cur = this.minutesOfDay(now);
    return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
  }

  private voiceCampaignShape(r: {
    id: string;
    departure_id: string;
    stop_id: string;
    status: string;
    trigger_reason: string;
    provider_mode: string;
    campaign_kind?: string | null;
    cancellation_reason?: string | null;
    tour_title?: string | null;
    stop_name?: string | null;
    started_at: Date;
    completed_at: Date | null;
    total_calls: number;
  }) {
    return {
      id: r.id,
      departureId: r.departure_id,
      stopId: r.stop_id,
      status: r.status,
      triggerReason: r.trigger_reason,
      providerMode: r.provider_mode,
      mode: r.provider_mode,
      campaignKind: (r.campaign_kind ?? 'ARRIVAL') as 'ARRIVAL' | 'WEATHER_CANCELLATION',
      cancellationReason: r.cancellation_reason ?? null,
      tourTitle: r.tour_title ?? undefined,
      stopName: r.stop_name ?? undefined,
      startedAt: new Date(r.started_at).toISOString(),
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      totalCalls: Number(r.total_calls),
    };
  }

  private voiceCallShape(r: {
    id: string;
    campaign_id: string;
    booking_id: string;
    phone_masked: string;
    language: string;
    status: string;
    attempts: number;
    response: string;
    provider_call_id: string | null;
    error: string | null;
  }) {
    return {
      id: r.id,
      campaignId: r.campaign_id,
      bookingId: r.booking_id,
      phoneMasked: r.phone_masked,
      language: r.language,
      status: r.status,
      attempts: Number(r.attempts),
      response: r.response,
      providerCallId: r.provider_call_id,
      error: r.error,
    };
  }

  /**
   * F11 LIVE dial via configured HTTP provider (VOICE_PROVIDER_URL).
   * Expected provider contract: POST {to, from, language, bookingId, stopLabel}
   * -> {callId, status, response?}. Any failure/non-2xx/no-callId = FAILED row;
   * a real call is only ever recorded with the provider-returned callId.
   */
  private async dialViaProvider(params: {
    phone: string;
    language: string;
    bookingId: string;
    stopLabel: string;
  }): Promise<{
    status: 'ANSWERED' | 'NO_ANSWER' | 'FAILED';
    response: 'COMING' | 'NEED_MORE_TIME' | 'NONE';
    providerCallId: string | null;
    error: string | null;
  }> {
    try {
      const res = await fetch(process.env.VOICE_PROVIDER_URL as string, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.VOICE_PROVIDER_API_KEY
            ? { Authorization: `Bearer ${process.env.VOICE_PROVIDER_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          to: params.phone,
          from: process.env.VOICE_FROM_NUMBER || '',
          language: params.language,
          bookingId: params.bookingId,
          stopLabel: params.stopLabel,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json().catch(() => ({}))) as { callId?: string; status?: string; response?: string };
      if (!res.ok || !data.callId) {
        return { status: 'FAILED', response: 'NONE', providerCallId: null, error: `provider HTTP ${res.status}` };
      }
      const st =
        data.status === 'ANSWERED' ? 'ANSWERED' : data.status === 'NO_ANSWER' || data.status === 'BUSY' ? 'NO_ANSWER' : 'FAILED';
      return {
        status: st,
        response:
          data.response === 'COMING' || data.response === 'NEED_MORE_TIME' ? data.response : 'NONE',
        providerCallId: data.callId,
        error: st === 'FAILED' ? 'provider reported failure' : null,
      };
    } catch (err) {
      return {
        status: 'FAILED',
        response: 'NONE',
        providerCallId: null,
        error: `provider unreachable: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * F11: start (or return existing) arrival campaign for (departure, stop).
   * MOCK provider only: LIVE requires a real provider integration (not built);
   * VOICE_LIVE_ENABLED=true logs a warning and stays MOCK — never fakes a call id.
   */
  async startArrivalCampaign(departureId: string, stopId?: string, triggerReason: 'ETA' | 'GEOFENCE' | 'MANUAL' = 'MANUAL') {
    const route = await this.loadRouteForDeparture(departureId);
    if (!route) throw new NotFoundException('Route not found for departure');
    const stop = stopId
      ? route.stops.find((s) => s.id === stopId)
      : (route.stops[route.stops.length - 1] ?? route.stops[0]);
    if (!stop) throw new NotFoundException('Route stop not found');

    return this.executeVoiceCampaign({
      departureId,
      stopId: stop.id,
      stopLabel: stop.label,
      triggerReason,
      campaignKind: 'ARRIVAL',
      bookingStatuses: ['CONFIRMED'],
    });
  }

  /** Admin emergency mass call under unclear weather to notify guests their trip is cancelled. */
  async startWeatherCancellationCampaign(departureId: string, reason: string) {
    const route = await this.loadRouteForDeparture(departureId);
    const stop = route?.stops[0] ?? null;
    const stopId =
      stop?.id ??
      (
        await this.pool.query<{ id: string }>(
          `SELECT rs.id FROM route_stops rs JOIN routes r ON r.id = rs.route_id
           WHERE r.departure_id = $1 OR r.tour_id = (SELECT tour_id FROM departures WHERE id = $1)
           ORDER BY rs.position ASC LIMIT 1`,
          [departureId],
        )
      ).rows[0]?.id;
    if (!stopId) throw new NotFoundException('Route stop not found for departure');

    const res = await this.executeVoiceCampaign({
      departureId,
      stopId,
      stopLabel: stop?.label ?? 'Pickup Point',
      triggerReason: 'WEATHER_UNCLEAR',
      campaignKind: 'WEATHER_CANCELLATION',
      cancellationReason: reason,
      bookingStatuses: ['CONFIRMED', 'PENDING_PAYMENT', 'CANCELLED', 'RESCHEDULED'],
    });

    if (res.created) {
      await this.pool.query(
        `INSERT INTO admin_alerts (id, departure_id, alert_type, severity, message)
         VALUES ($1,$2,'WEATHER_MASS_CALL','WARN',$3)`,
        [randomUUID(), departureId, `Admin initiated weather cancellation mass call (${reason})`],
      );
    }
    return res;
  }

  private async executeVoiceCampaign(params: {
    departureId: string;
    stopId: string;
    stopLabel: string;
    triggerReason: 'ETA' | 'GEOFENCE' | 'MANUAL' | 'WEATHER_UNCLEAR';
    campaignKind: 'ARRIVAL' | 'WEATHER_CANCELLATION';
    cancellationReason?: string;
    bookingStatuses: string[];
  }) {
    const { departureId, stopId, stopLabel, triggerReason, campaignKind, cancellationReason, bookingStatuses } = params;
    const existing = await this.pool.query<{
      id: string;
      provider_mode: string;
      status: string;
    }>(
      `SELECT id, provider_mode, status FROM voice_campaigns
       WHERE departure_id = $1 AND stop_id = $2 AND COALESCE(campaign_kind, 'ARRIVAL') = $3`,
      [departureId, stopId, campaignKind],
    );
    if (existing.rows[0]) {
      return {
        campaignId: existing.rows[0].id,
        providerMode: existing.rows[0].provider_mode,
        status: 'ALREADY_RUNNING',
        created: false,
      };
    }

    const liveRequested = process.env.VOICE_LIVE_ENABLED === 'true';
    const providerUrl = process.env.VOICE_PROVIDER_URL || '';
    const providerMode: 'MOCK' | 'LIVE' = liveRequested && providerUrl ? 'LIVE' : 'MOCK';
    if (liveRequested && !providerUrl) {
      console.warn('[voice] VOICE_LIVE_ENABLED=true but VOICE_PROVIDER_URL unset; staying in MOCK mode');
    }
    const cfg = this.voiceConfig();
    const depRes = await this.pool.query<{ starts_at: Date }>('SELECT starts_at FROM departures WHERE id = $1', [departureId]);
    const depStarts = depRes.rows[0]?.starts_at ? new Date(depRes.rows[0].starts_at) : new Date();
    const quietNow =
      campaignKind === 'WEATHER_CANCELLATION' ? false : this.inQuietWindow(new Date()) && !this.inQuietWindow(depStarts);

    const bookings = await this.pool.query<{
      id: string;
      user_id: string;
      seats: number;
      phone_e164_encrypted: string | null;
      voice_call_consent: boolean;
      preferred_language: string | null;
    }>(
      `SELECT b.id, b.user_id, b.seats, b.phone_e164_encrypted, b.voice_call_consent, b.preferred_language
       FROM bookings b WHERE b.departure_id = $1 AND b.status = ANY($2::text[]) ORDER BY b.created_at ASC`,
      [departureId, bookingStatuses],
    );
    const prefs = await this.pool.query<{
      user_id: string;
      voice_call_consent: boolean;
      consent_at: Date | null;
      preferred_language: string;
      phone_masked: string | null;
    }>(
      'SELECT user_id, voice_call_consent, consent_at, preferred_language, phone_masked FROM user_voice_preferences',
      [],
    );
    const prefByUser = new Map(prefs.rows.map((p) => [p.user_id, p]));

    const todayCount = await this.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM voice_calls WHERE created_at >= date_trunc('day', NOW())`,
    );
    const dailyBudget = Math.max(0, cfg.dailyCap - Number(todayCount.rows[0]?.n ?? '0'));
    const dialBudget = Math.min(cfg.perCampaignCap, dailyBudget);

    const campaignId = randomUUID();
    await this.pool.query(
      `INSERT INTO voice_campaigns (id, departure_id, stop_id, status, trigger_reason, provider_mode, campaign_kind, cancellation_reason, total_calls)
       VALUES ($1,$2,$3,'IN_PROGRESS',$4,$5,$6,$7,0)`,
      [campaignId, departureId, stopId, triggerReason, providerMode, campaignKind, cancellationReason ?? null],
    );

    const emitClient = await this.pool.connect();
    const emit = async (type: Parameters<typeof createEventEnvelope>[0], aggregateId: string, payload: Record<string, unknown>) => {
      await insertOutboxEvent(emitClient, createEventEnvelope(type, 'tracking-ops', aggregateId, payload));
    };
    let dialled = 0;
    let answered = 0;
    let noAnswer = 0;
    let failed = 0;
    let skipped = 0;
    try {
      await emit('voice.campaign.started', departureId, {
        campaignId,
        departureId,
        stopId,
        triggerReason,
        campaignKind,
        providerMode,
        totalCalls: bookings.rows.length,
      });

      const processBooking = async (b: (typeof bookings.rows)[number]) => {
        const callId = randomUUID();
        const pref = prefByUser.get(b.user_id);
        const phone = b.phone_e164_encrypted
          ? decryptPhoneE164(b.phone_e164_encrypted, process.env.PHONE_ENCRYPTION_KEY)
          : null;
        const masked = phone ? maskPhoneE164(phone) : (pref?.phone_masked ?? '');
        const recordSkip = async (status: string) => {
          skipped += 1;
          await this.pool.query(
            `INSERT INTO voice_calls (id, campaign_id, booking_id, phone_masked, language, status, attempts, response)
             VALUES ($1,$2,$3,$4, $5, $6, 0, 'NONE')
             ON CONFLICT (campaign_id, booking_id) DO NOTHING`,
            [callId, campaignId, b.id, masked, b.preferred_language ?? pref?.preferred_language ?? 'en', status],
          );
        };
        // Booking-level consent+phone gates dialling; user-level opt-out only
        // classifies guests who never consented on this booking.
        if (!b.voice_call_consent || !phone) {
          if (pref && !pref.voice_call_consent && pref.consent_at) return recordSkip('OPTED_OUT');
          return recordSkip('SKIPPED_NO_CONSENT');
        }
        if (quietNow) return recordSkip('SKIPPED_QUIET_HOURS');
        if (dialled >= dialBudget) {
          failed += 1;
          await this.pool.query(
            `INSERT INTO voice_calls (id, campaign_id, booking_id, phone_masked, language, status, attempts, response, error)
             VALUES ($1,$2,$3,'', $4, 'FAILED', 0, 'NONE', 'call cap reached')
             ON CONFLICT (campaign_id, booking_id) DO NOTHING`,
            [callId, campaignId, b.id, b.preferred_language ?? 'en'],
          );
          return;
        }
        const language = b.preferred_language ?? pref?.preferred_language ?? 'en';
        if (providerMode === 'LIVE') {
          const isProd = process.env.NODE_ENV === 'production';
          const allow = (process.env.VOICE_TEST_ALLOWLIST ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if (!isProd && (allow.length === 0 || !allow.includes(phone))) {
            failed += 1;
            await this.pool.query(
              `INSERT INTO voice_calls (id, campaign_id, booking_id, phone_masked, language, status, attempts, response, error)
               VALUES ($1,$2,$3,$4,$5,'FAILED',0,'NONE','not in test allowlist')
               ON CONFLICT (campaign_id, booking_id) DO NOTHING`,
              [callId, campaignId, b.id, masked, language],
            );
            return;
          }
        }
        dialled += 1;
        await emit('voice.call.status.changed', campaignId, { callId, campaignId, status: 'RINGING', attempts: 1 });
        let outcome: { status: 'ANSWERED' | 'NO_ANSWER' | 'FAILED'; response: 'COMING' | 'NEED_MORE_TIME' | 'NONE' };
        let attempts = 1;
        let providerCallId: string | null = null;
        let error: string | null = null;
        if (providerMode === 'LIVE') {
          let r = await this.dialViaProvider({ phone, language, bookingId: b.id, stopLabel });
          while (r.status === 'NO_ANSWER' && attempts <= cfg.maxRetries) {
            attempts += 1;
            r = await this.dialViaProvider({ phone, language, bookingId: b.id, stopLabel });
          }
          outcome = r;
          providerCallId = r.providerCallId;
          error = r.error;
        } else {
          outcome = mockCallOutcome(b.id, 1);
          while (outcome.status === 'NO_ANSWER' && attempts <= cfg.maxRetries) {
            attempts += 1;
            outcome = mockCallOutcome(b.id, attempts);
          }
          providerCallId = outcome.status === 'FAILED' ? null : `mock-${callId}`;
          error =
            outcome.status === 'FAILED'
              ? 'provider timeout (mock)'
              : outcome.status === 'NO_ANSWER'
                ? 'sms fallback queued (mock)'
                : null;
        }
        await this.pool.query(
          `INSERT INTO voice_calls (id, campaign_id, booking_id, phone_masked, language, status, attempts, response, provider_call_id, error)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (campaign_id, booking_id) DO NOTHING`,
          [callId, campaignId, b.id, masked, language, outcome.status, attempts, outcome.response, providerCallId, error],
        );
        await emit('voice.call.status.changed', campaignId, { callId, campaignId, status: outcome.status, attempts });
        if (outcome.status === 'ANSWERED') {
          answered += 1;
          if (outcome.response !== 'NONE') {
            await emit('voice.call.response.received', campaignId, { callId, campaignId, response: outcome.response });
            if (outcome.response === 'NEED_MORE_TIME') {
              await this.pool.query(
                `INSERT INTO admin_alerts (id, departure_id, alert_type, severity, message)
                 VALUES ($1,$2,'VOICE_RESPONSE','WARN',$3)`,
                [
                  randomUUID(),
                  departureId,
                  campaignKind === 'WEATHER_CANCELLATION'
                    ? `Guest pressed 2 (callback assistance needed for weather cancellation) — booking ${b.id.slice(0, 8)}…`
                    : `Guest pressed 2 (needs more time) at ${stopLabel} — booking ${b.id.slice(0, 8)}…`,
                ],
              );
            }
          }
        } else if (outcome.status === 'NO_ANSWER') {
          noAnswer += 1;
        } else {
          failed += 1;
        }
      };

      for (let i = 0; i < bookings.rows.length; i += cfg.maxConcurrent) {
        await Promise.all(bookings.rows.slice(i, i + cfg.maxConcurrent).map((b) => processBooking(b)));
      }

      await this.pool.query(
        `UPDATE voice_campaigns SET status = 'COMPLETED', completed_at = NOW(), total_calls = $1 WHERE id = $2`,
        [bookings.rows.length, campaignId],
      );
      await emit('voice.campaign.completed', departureId, {
        campaignId,
        departureId,
        stopId,
        answeredCount: answered,
        noAnswerCount: noAnswer,
        failedCount: failed,
        skippedCount: skipped,
      });
    } finally {
      emitClient.release();
    }
    return { campaignId, providerMode, campaignKind, status: 'STARTED', created: true };
  }

  async retryFailedCampaign(campaignId: string) {
    const cfg = this.voiceConfig();
    const camp = await this.pool.query<{ provider_mode: string; stop_label: string }>(
      `SELECT c.provider_mode, s.name AS stop_label
       FROM voice_campaigns c JOIN route_stops s ON s.id = c.stop_id WHERE c.id = $1`,
      [campaignId],
    );
    const providerMode = camp.rows[0]?.provider_mode ?? 'MOCK';
    const stopLabel = camp.rows[0]?.stop_label ?? 'your stop';
    const { rows } = await this.pool.query<{
      id: string;
      booking_id: string;
      status: string;
      attempts: number;
      phone_e164_encrypted: string | null;
      language: string;
    }>(
      `SELECT vc.id, vc.booking_id, vc.status, vc.attempts, b.phone_e164_encrypted, vc.language
       FROM voice_calls vc JOIN bookings b ON b.id = vc.booking_id
       WHERE vc.campaign_id = $1 AND vc.status IN ('NO_ANSWER','FAILED') AND vc.attempts <= $2`,
      [campaignId, cfg.maxRetries],
    );
    let retried = 0;
    for (const call of rows) {
      const attempt = Number(call.attempts) + 1;
      if (providerMode === 'LIVE') {
        const phone = decryptPhoneE164(call.phone_e164_encrypted, process.env.PHONE_ENCRYPTION_KEY);
        if (!phone) continue;
        const allow = (process.env.VOICE_TEST_ALLOWLIST ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (process.env.NODE_ENV !== 'production' && (allow.length === 0 || !allow.includes(phone))) continue;
        const r = await this.dialViaProvider({ phone, language: call.language, bookingId: call.booking_id, stopLabel });
        await this.pool.query(
          `UPDATE voice_calls SET status = $1, attempts = $2, response = $3, provider_call_id = COALESCE($4, provider_call_id), error = $5, updated_at = NOW() WHERE id = $6`,
          [r.status, attempt, r.response, r.providerCallId, r.error, call.id],
        );
      } else {
        const outcome = mockCallOutcome(call.booking_id, attempt);
        await this.pool.query(
          `UPDATE voice_calls SET status = $1, attempts = $2, response = $3, provider_call_id = COALESCE($4, provider_call_id), updated_at = NOW() WHERE id = $5`,
          [outcome.status, attempt, outcome.response, outcome.status === 'FAILED' ? null : `mock-${call.id}`, call.id],
        );
      }
      retried += 1;
    }
    const skippedRes = await this.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM voice_calls WHERE campaign_id = $1 AND status IN ('NO_ANSWER','FAILED') AND attempts > $2`,
      [campaignId, cfg.maxRetries],
    );
    return { campaignId, retriedCount: retried, skippedCount: Number(skippedRes.rows[0]?.n ?? '0') };
  }

  async getVoiceCampaigns() {
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      stop_id: string;
      status: string;
      trigger_reason: string;
      provider_mode: string;
      campaign_kind: string | null;
      cancellation_reason: string | null;
      tour_title: string | null;
      stop_name: string | null;
      started_at: Date;
      completed_at: Date | null;
      total_calls: number;
    }>(
      `SELECT vc.*, t.title AS tour_title, rs.name AS stop_name
       FROM voice_campaigns vc
       LEFT JOIN departures d ON d.id = vc.departure_id
       LEFT JOIN tours t ON t.id = d.tour_id
       LEFT JOIN route_stops rs ON rs.id = vc.stop_id
       ORDER BY vc.started_at DESC LIMIT 50`,
    );
    return rows.map((r) => this.voiceCampaignShape(r));
  }

  async getVoiceCampaignDetail(campaignId: string) {
    const cRes = await this.pool.query<{
      id: string;
      departure_id: string;
      stop_id: string;
      status: string;
      trigger_reason: string;
      provider_mode: string;
      campaign_kind: string | null;
      cancellation_reason: string | null;
      tour_title: string | null;
      stop_name: string | null;
      started_at: Date;
      completed_at: Date | null;
      total_calls: number;
    }>(
      `SELECT vc.*, t.title AS tour_title, rs.name AS stop_name
       FROM voice_campaigns vc
       LEFT JOIN departures d ON d.id = vc.departure_id
       LEFT JOIN tours t ON t.id = d.tour_id
       LEFT JOIN route_stops rs ON rs.id = vc.stop_id
       WHERE vc.id = $1`,
      [campaignId],
    );
    const campaign = cRes.rows[0];
    if (!campaign) throw new NotFoundException('Voice campaign not found');
    const callsRes = await this.pool.query<{
      id: string;
      campaign_id: string;
      booking_id: string;
      phone_masked: string;
      language: string;
      status: string;
      attempts: number;
      response: string;
      provider_call_id: string | null;
      error: string | null;
    }>('SELECT * FROM voice_calls WHERE campaign_id = $1 ORDER BY created_at ASC', [campaignId]);
    const templateKey = campaign.campaign_kind === 'WEATHER_CANCELLATION' ? 'weather_cancellation' : 'arrival_eta';
    const tplRes = await this.pool.query<{ language: string; text: string }>(
      `SELECT DISTINCT ON (language) language, text FROM voice_templates WHERE key = $1 ORDER BY language, version DESC`,
      [templateKey],
    );
    const templatePreview: Record<string, string> = {};
    for (const t of tplRes.rows) {
      templatePreview[t.language] = t.text
        .replaceAll('{{tour}}', campaign.tour_title ?? 'Kerala Excursion')
        .replaceAll('{{reason}}', campaign.cancellation_reason ?? 'Unclear and unsafe weather conditions')
        .replaceAll('{{stop}}', campaign.stop_name ?? 'Pickup Jetty');
    }
    return {
      campaign: this.voiceCampaignShape(campaign),
      calls: callsRes.rows.map((r) => this.voiceCallShape(r)),
      templatePreview,
    };
  }

  async getGuideCallResponses(departureId: string) {
    const { rows } = await this.pool.query<{
      booking_id: string;
      full_name: string;
      response: string;
      seats: number;
      updated_at: Date;
    }>(
      `SELECT vc.booking_id, u.full_name, vc.response, b.seats, vc.updated_at
       FROM voice_calls vc
       JOIN voice_campaigns c ON c.id = vc.campaign_id
       JOIN bookings b ON b.id = vc.booking_id
       JOIN users u ON u.id = b.user_id
       WHERE c.departure_id = $1 AND vc.response <> 'NONE'
       ORDER BY vc.updated_at DESC`,
      [departureId],
    );
    return rows.map((r) => ({
      bookingId: r.booking_id,
      guestFirstName: r.full_name.split(' ')[0] ?? null,
      response: r.response,
      seats: r.seats,
      respondedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async getGuideAlertsSummary(departureId: string) {
    const { rows } = await this.pool.query<{ status: string; response: string; n: string }>(
      `SELECT vc.status, vc.response, count(*)::text AS n
       FROM voice_calls vc JOIN voice_campaigns c ON c.id = vc.campaign_id
       WHERE c.departure_id = $1 GROUP BY vc.status, vc.response`,
      [departureId],
    );
    const count = (status: string, response?: string): number =>
      rows
        .filter((r) => r.status === status && (response === undefined || r.response === response))
        .reduce((acc, r) => acc + Number(r.n), 0);
    return {
      departureId,
      totalCalls: rows.reduce((acc, r) => acc + Number(r.n), 0),
      answered: count('ANSWERED'),
      coming: count('ANSWERED', 'COMING'),
      needMoreTime: count('ANSWERED', 'NEED_MORE_TIME'),
      noAnswer: count('NO_ANSWER'),
      failed: count('FAILED'),
      optedOut: count('OPTED_OUT'),
      skippedNoConsent: count('SKIPPED_NO_CONSENT'),
      skippedQuietHours: count('SKIPPED_QUIET_HOURS'),
      updatedAt: new Date().toISOString(),
    };
  }

  async waitGrace(departureId: string, stopId: string, graceMinutes: number) {
    const upd = await this.pool.query<{ id: string }>(
      `UPDATE route_stops SET grace_minutes = $1
       WHERE id = $2 AND route_id IN (
         SELECT id FROM routes WHERE departure_id = $3
            OR tour_id = (SELECT tour_id FROM departures WHERE id = $3))
       RETURNING id`,
      [graceMinutes, stopId, departureId],
    );
    if (!upd.rows[0]) throw new NotFoundException('Route stop not found for departure');
    return {
      departureId,
      stopId,
      graceMinutes,
      expiresAt: new Date(Date.now() + graceMinutes * 60 * 1000).toISOString(),
    };
  }

  private voiceWebhookSecret(): string {
    return process.env.VOICE_WEBHOOK_SECRET || 'demo-webhook-secret';
  }

  /** Hex HMAC-equivalent check: sha256(`${message}:${secret}`) (demo-grade scheme). */
  private verifyVoiceHmac(message: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = createHash('sha256').update(`${message}:${this.voiceWebhookSecret()}`).digest('hex');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private verifyVoiceSignature(message: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = createHash('sha256').update(`${message}:${this.voiceWebhookSecret()}`).digest('hex');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
  }

  private async recordCallResponse(
    call: { id: string; campaign_id: string; booking_id: string; status: string },
    response: 'COMING' | 'NEED_MORE_TIME',
  ) {
    await this.pool.query(
      `UPDATE voice_calls SET response = $1, status = 'ANSWERED', updated_at = NOW() WHERE id = $2`,
      [response, call.id],
    );
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('voice.call.response.received', 'tracking-ops', call.campaign_id, {
          callId: call.id,
          campaignId: call.campaign_id,
          response,
        }),
      );
    } finally {
      emitClient.release();
    }
    if (response === 'NEED_MORE_TIME') {
      const dep = await this.pool.query<{ departure_id: string }>(
        'SELECT departure_id FROM voice_campaigns WHERE id = $1',
        [call.campaign_id],
      ).catch(() => ({ rows: [] as Array<{ departure_id: string }> }));
      const depId = dep.rows[0]?.departure_id;
      if (depId) {
        await this.pool.query(
          `INSERT INTO admin_alerts (id, departure_id, alert_type, severity, message)
           VALUES ($1,$2,'VOICE_RESPONSE','WARN',$3)`,
          [randomUUID(), depId, `Guest pressed 2 (needs more time) — booking ${call.booking_id.slice(0, 8)}…`],
        );
      }
    }
  }

  async handleVoiceStatusWebhook(params: {
    providerCallId: string;
    status: string;
    signature?: string;
    durationSeconds?: number;
  }) {
    const { rows } = await this.pool.query<{
      id: string;
      campaign_id: string;
      booking_id: string;
      phone_masked: string;
      language: string;
      status: string;
      attempts: number;
      response: string;
      provider_call_id: string | null;
      error: string | null;
      provider_mode: string;
    }>(
      `SELECT vc.id, vc.campaign_id, vc.booking_id, vc.phone_masked, vc.language, vc.status, vc.attempts, vc.response, vc.provider_call_id, vc.error, c.provider_mode
       FROM voice_calls vc JOIN voice_campaigns c ON c.id = vc.campaign_id
       WHERE vc.provider_call_id = $1 LIMIT 1`,
      [params.providerCallId],
    );
    const call = rows[0];
    if (!call) throw new NotFoundException('Voice call not found');
    if (
      call.provider_mode === 'LIVE' &&
      !this.verifyVoiceHmac(`${params.providerCallId}.${params.status}`, params.signature)
    ) {
      throw new ForbiddenException('Invalid voice webhook signature');
    }
    if (call.status !== params.status) {
      await this.pool.query(
        `UPDATE voice_calls SET status = $1, duration_seconds = COALESCE($2, duration_seconds), updated_at = NOW() WHERE id = $3`,
        [params.status, params.durationSeconds ?? null, call.id],
      );
      const emitClient = await this.pool.connect();
      try {
        await insertOutboxEvent(
          emitClient,
          createEventEnvelope('voice.call.status.changed', 'tracking-ops', call.campaign_id, {
            callId: call.id,
            campaignId: call.campaign_id,
            status: params.status,
            attempts: Number(call.attempts),
          }),
        );
      } finally {
        emitClient.release();
      }
    }
    return this.voiceCallShape({ ...call, status: params.status });
  }

  async handleVoiceDtmfWebhook(params: { providerCallId: string; digits: string; signature?: string }) {
    const { rows } = await this.pool.query<{
      id: string;
      campaign_id: string;
      booking_id: string;
      phone_masked: string;
      language: string;
      status: string;
      attempts: number;
      response: string;
      provider_call_id: string | null;
      error: string | null;
      provider_mode: string;
    }>(
      `SELECT vc.id, vc.campaign_id, vc.booking_id, vc.phone_masked, vc.language, vc.status, vc.attempts, vc.response, vc.provider_call_id, vc.error, c.provider_mode
       FROM voice_calls vc JOIN voice_campaigns c ON c.id = vc.campaign_id
       WHERE vc.provider_call_id = $1 LIMIT 1`,
      [params.providerCallId],
    );
    const call = rows[0];
    if (!call) throw new NotFoundException('Voice call not found');
    if (
      call.provider_mode === 'LIVE' &&
      !this.verifyVoiceHmac(`${params.providerCallId}.${params.digits}`, params.signature)
    ) {
      throw new ForbiddenException('Invalid voice webhook signature');
    }
    const response = params.digits === '2' ? 'NEED_MORE_TIME' : 'COMING';
    if (call.response !== response) {
      await this.recordCallResponse(call, response as 'COMING' | 'NEED_MORE_TIME');
    }
    return this.voiceCallShape({ ...call, status: 'ANSWERED', response });
  }

  /** F11 guest keypad respond (x-call-token = sha256(callId:secret) hex, demo-grade). */
  async respondToCall(params: { callId: string; token: string; response: 'COMING' | 'NEED_MORE_TIME' }) {
    const { rows } = await this.pool.query<{
      id: string;
      campaign_id: string;
      booking_id: string;
      phone_masked: string;
      language: string;
      status: string;
      attempts: number;
      response: string;
      provider_call_id: string | null;
      error: string | null;
    }>('SELECT * FROM voice_calls WHERE id = $1', [params.callId]);
    const call = rows[0];
    if (!call) throw new NotFoundException('Voice call not found');
    const expected = createHash('sha256').update(`${params.callId}:${this.voiceWebhookSecret()}`).digest('hex');
    const a = Buffer.from(params.token ?? '');
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid call token');
    }
    if (call.response !== params.response) {
      await this.recordCallResponse(call, params.response);
    }
    return this.voiceCallShape({ ...call, status: 'ANSWERED', response: params.response });
  }

  async listAdminAlerts() {
    const { rows } = await this.pool.query(
      `SELECT a.*, t.title AS tour_title
       FROM admin_alerts a
       LEFT JOIN departures d ON d.id = a.departure_id
       LEFT JOIN tours t ON t.id = d.tour_id
       ORDER BY a.created_at DESC LIMIT 50`,
    );
    return rows;
  }

  async listAuditLogs() {
    const { rows } = await this.pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100');
    return rows;
  }
}
