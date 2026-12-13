import { correlate } from './trace.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { Redis } from 'ioredis';
import { fail, uuid, type Actor } from './policy.js';
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
type Client = PoolClient | Pool;
export async function emit(c: Client, type: string, dep: string, payload: object) {
  const e = { id: randomUUID(), type, key: dep, version: 1, occurredAt: new Date().toISOString(), payload };
  await correlate(e.id);
  await c.query('INSERT INTO outbox_events(id,topic,aggregate_id,payload) VALUES($1,$2,$3,$4)', [e.id, type, dep, e]);
}
export async function tx<T>(db: Pool, fn: (c: PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const v = await fn(c);
    await c.query('COMMIT');
    return v;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
const trip = `SELECT d.id AS "departureId",t.id AS "tourId",t.title AS "tourTitle",d.starts_at AS "startsAt",d.pickup_status AS "guideStatus",json_build_object('id',t.id,'name',t.pickup_point_name,'lat',t.pickup_lat,'lng',t.pickup_lng) AS "pickupPoint",(SELECT count(*)::int FROM bookings WHERE departure_id=d.id AND status IN ('CONFIRMED','CHECKED_IN')) AS "manifestCount" FROM departures d JOIN tours t ON t.id=d.tour_id JOIN guides g ON g.id=d.guide_id`;
export class Operations {
  private timers = new Map<string, NodeJS.Timeout>();
  constructor(
    private db: Pool,
    private cache: Redis,
  ) {}
  async access(a: Actor, dep: string) {
    uuid.parse(dep);
    const {
      rows: [r],
    } = await this.db.query(
      `SELECT 1 FROM departures d JOIN guides g ON g.id=d.guide_id WHERE d.id=$1 AND ($2='admin' OR ($2='guide' AND g.user_id=$3) OR ($2='tourist' AND EXISTS(SELECT 1 FROM bookings b WHERE b.departure_id=d.id AND b.user_id=$3 AND b.status IN ('CONFIRMED','CHECKED_IN'))))`,
      [dep, a.role, a.sub],
    );
    if (!r) fail('FORBIDDEN', 403);
  }
  async pickup(dep: string) {
    const {
      rows: [r],
    } = await this.db.query(
      `SELECT d.pickup_status AS "guideStatus",d.guide_arrived_at AS "confirmedArrivalAt",json_build_object('id',t.id,'name',t.pickup_point_name,'lat',t.pickup_lat,'lng',t.pickup_lng) AS "pickupPoint" FROM departures d JOIN tours t ON t.id=d.tour_id WHERE d.id=$1`,
      [dep],
    );
    if (!r) fail('NOT_FOUND', 404);
    const pos = JSON.parse((await this.cache.get('gps:' + dep)) ?? 'null');
    return {
      departureId: dep,
      ...r,
      lastReportedLocation: pos
        ? { lat: pos.lat, lng: pos.lng, headingDeg: pos.headingDeg, speedKmh: pos.speedKmh, reportedAt: pos.reportedAt }
        : null,
      etaMinutes: r.guideStatus === 'ARRIVED' ? 0 : (pos?.etaMinutes ?? null),
      updatedAt: pos?.reportedAt ?? new Date().toISOString(),
    };
  }
  async guide(a: Actor, dep?: string, action?: string) {
    if (!dep)
      return (await this.db.query(trip + " WHERE $1='admin' OR g.user_id=$2 ORDER BY d.starts_at", [a.role, a.sub]))
        .rows;
    await this.access(a, dep);
    if (action === 'manifest')
      return (
        await this.db.query(
          `SELECT b.id AS "bookingId",u.full_name AS "guestName",b.seats,b.status,b.status='CHECKED_IN' AS "checkedIn" FROM bookings b JOIN users u ON u.id=b.user_id WHERE departure_id=$1 AND b.status IN ('CONFIRMED','CHECKED_IN') ORDER BY u.full_name`,
          [dep],
        )
      ).rows;
    await tx(this.db, async (c) => {
      const {
        rows: [r],
      } = await c.query(
        `SELECT d.*,g.user_id,t.pickup_lat,t.pickup_lng FROM departures d JOIN guides g ON g.id=d.guide_id JOIN tours t ON t.id=d.tour_id WHERE d.id=$1 FOR UPDATE OF d`,
        [dep],
      );
      if (a.role !== 'admin' && a.sub !== r.user_id) fail('FORBIDDEN', 403);
      if (r.status === 'CANCELLED') fail('CANCELLED_DEPARTURE', 409);
      if (r.pickup_status === 'ARRIVED') return;
      const arrived = action === 'arrived';
      await c.query(
        "UPDATE departures SET pickup_status=$2,guide_arrived_at=CASE WHEN $2='ARRIVED' THEN now() END WHERE id=$1",
        [dep, arrived ? 'ARRIVED' : 'EN_ROUTE'],
      );
      if (arrived)
        await emit(c, 'guide.arrived', dep, {
          departureId: dep,
          guideId: r.guide_id,
          arrivedAt: new Date().toISOString(),
          lat: r.pickup_lat,
          lng: r.pickup_lng,
        });
    });
    if (action === 'arrived') return this.pickup(dep);
    return (await this.db.query(trip + ' WHERE d.id=$1', [dep])).rows[0];
  }
  async alerts(trigger = false) {
    const offset = Number(await this.cache.get('demo:minutes'));
    if (trigger)
      await tx(this.db, async (c) => {
        const { rows } = await c.query(
          `UPDATE departures d SET missing_guide_alerted=true FROM tours t WHERE t.id=d.tour_id AND d.status='SCHEDULED' AND d.pickup_status='NOT_STARTED' AND NOT d.missing_guide_alerted AND d.starts_at BETWEEN now()+($1-30)*interval '1 minute' AND now()+($1+30)*interval '1 minute' RETURNING d.id,d.starts_at,t.title`,
          [offset],
        );
        for (const d of rows) {
          await c.query(
            "INSERT INTO admin_alerts(id,departure_id,alert_type,severity,message) VALUES ($1,$2,'MISSING_GUIDE_30M','CRITICAL',$3)",
            [randomUUID(), d.id, 'No guide check-in for ' + d.title],
          );
          await emit(c, 'alert.missing_guide', d.id, {
            departureId: d.id,
            tourTitle: d.title,
            startsAt: d.starts_at,
            alertedAt: new Date().toISOString(),
          });
        }
      });
    return (
      await this.db.query(
        `SELECT id,departure_id AS "departureId",replace(alert_type,'MISSING_GUIDE_30M','MISSING_GUIDE') AS type,severity,message,acknowledged,created_at AS "createdAt" FROM admin_alerts ORDER BY created_at DESC LIMIT 200`,
      )
    ).rows;
  }
  async gps(dep: string) {
    const {
      rows: [r],
    } = await this.db.query(
      "UPDATE departures SET pickup_status='EN_ROUTE' WHERE id=$1 AND status='SCHEDULED' RETURNING route_waypoints",
      [uuid.parse(dep)],
    );
    if (!r) fail('NOT_FOUND', 404);
    const route = z
      .array(z.object({ lat: z.number(), lng: z.number() }))
      .min(2)
      .parse(r.route_waypoints);
    clearInterval(this.timers.get(dep));
    let tick = 0;
    const advance = async () => {
      const i = Math.min(route.length - 2, Math.floor(tick / 8)),
        p = tick / 8 - i;
      const a = route[i],
        b = route[i + 1],
        end = tick >= 8 * (route.length - 1);
      if (end) {
        clearInterval(this.timers.get(dep));
        this.timers.delete(dep);
      }
      tick++;
      const pos = {
        departureId: dep,
        lat: a.lat + (b.lat - a.lat) * p,
        lng: a.lng + (b.lng - a.lng) * p,
        reportedAt: new Date().toISOString(),
        guideStatus: 'EN_ROUTE',
        speedKmh: end ? 0 : 18,
        headingDeg: ((Math.atan2(b.lng - a.lng, b.lat - a.lat) * 180) / Math.PI + 360) % 360,
        etaMinutes: end ? 0 : Math.ceil((8 * (route.length - 1) - tick + 1) / 20),
      };
      await this.cache.set('gps:' + dep, JSON.stringify(pos), 'EX', 3600);
      await emit(this.db, 'pickup.location.updated', dep, pos);
    };
    await advance();
    this.timers.set(
      dep,
      setInterval(() => void advance().catch(() => console.warn('SIMULATION GPS update failed')), 3000),
    );
    return { started: true, departureId: dep, intervalSeconds: 3, route: 'SIMULATION' };
  }
  async reset() {
    if (process.env.DEMO_RESET_ENABLED !== 'true' || !process.env.DEMO_SEED_PATH) fail('RESET_DISABLED', 403);
    const seed = await readFile(process.env.DEMO_SEED_PATH, 'utf8');
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
    const c = await this.db.connect();
    try {
      if ((await c.query("SELECT 1 FROM users WHERE email NOT LIKE '%@demo.test' LIMIT 1")).rowCount)
        fail('DEMO_ONLY', 403);
      await c.query('BEGIN');
      await c.query('TRUNCATE users,tours,processed_events,outbox_events,legacy_import_files CASCADE');
      await c.query(seed.replace(/^BEGIN;|^COMMIT;/gm, ''));
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
    for (const prefix of ['seats', 'departures', 'health', 'health-level', 'scenario', 'gps', 'demo', 'qr:used']) {
      const keys = await this.cache.keys(prefix + ':*');
      if (keys.length) await this.cache.del(...keys);
    }
    return {
      reset: true,
      seededCounts: (
        await this.db.query(
          'SELECT (SELECT count(*)::int FROM bookings) AS bookings,(SELECT count(*)::int FROM departures) AS departures',
        )
      ).rows[0],
    };
  }
}
