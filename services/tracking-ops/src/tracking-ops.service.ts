import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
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
  derivePublicKeyPem,
  ed25519KeyId,
  insertOutboxEvent,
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
    await this.outboxRelay.start();
    // 3-second GPS simulator tick
    this.simTimer = setInterval(() => void this.tickSimulators(), 3000);
    // Check missing-guide 30-min alerts every 5 seconds
    this.alertTimer = setInterval(() => void this.scanMissingGuides(), 5000);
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
    return [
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
  ): Promise<void> {
    const reportedAt = new Date().toISOString();
    const payload = {
      departureId,
      lat: wp.lat,
      lng: wp.lng,
      pickupStatus,
      speedKmh,
      headingDeg: 62,
      etaMinutes,
      reportedAt,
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
