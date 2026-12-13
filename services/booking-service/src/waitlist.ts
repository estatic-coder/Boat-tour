import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { applied, enqueue } from './storage.js';
import { Seats } from './seats.js';
import type { Actor } from './checkin.js';
import type { Bookings } from './bookings.js';
const id = z.string().uuid();
const entryFields =
  'id,user_id AS "userId",departure_id AS "departureId",seats,status,position,created_at AS "createdAt"';
const offerFields =
  'o.id,o.entry_id AS "entryId",o.departure_id AS "departureId",o.seats,o.status,o.expires_at AS "expiresAt",o.created_at AS "createdAt"';
const offerSelect =
  'SELECT ' + offerFields + ' FROM waitlist_offers o JOIN waitlist_entries e ON e.id=o.entry_id WHERE e.user_id=$1';
function tourist(a: Actor) {
  if (a.role !== 'tourist') throw new Error('FORBIDDEN');
  return a.id;
}
export class Waitlist {
  constructor(
    private pool: Pool,
    private seats: Seats,
    private duration = 900,
  ) {}
  private async locked<T>(dep: string, work: (db: PoolClient, remaining: number) => Promise<T>) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const {
        rows: [row],
      } = await c.query(
        `SELECT seats_remaining,to_char(starts_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day FROM departures WHERE id=$1 FOR UPDATE`,
        [dep],
      );
      if (!row) throw new Error('DEPARTURE_UNAVAILABLE');
      const result = await work(c, row.seats_remaining);
      await c.query('COMMIT');
      await this.seats.clearDays([row.day]).catch(() => null);
      return result;
    } catch (error) {
      await c.query('ROLLBACK');
      await this.seats.invalidate(dep).catch(() => null);
      throw error;
    } finally {
      c.release();
    }
  }
  async join(a: Actor, input: unknown) {
    const user = tourist(a);
    const { departureId: dep, seats } = z
      .object({ departureId: id, seats: z.number().int().min(1).max(8) })
      .strict()
      .parse(input);
    return this.locked(dep, async (c, n) => {
      const existing = await c.query(
        'SELECT ' +
          entryFields +
          " FROM waitlist_entries WHERE departure_id=$1 AND user_id=$2 AND status IN ('WAITING','OFFERED')",
        [dep, user],
      );
      if (existing.rowCount) return existing.rows[0];
      if (n >= seats) throw new Error('SEATS_AVAILABLE');
      const result = await c.query(
        `INSERT INTO waitlist_entries(id,departure_id,user_id,seats,status,position)
 SELECT $1,$2,$3,$4,'WAITING',(SELECT count(*)+1 FROM waitlist_entries WHERE departure_id=$2 AND status IN ('WAITING','OFFERED'))
 FROM departures WHERE id=$2 AND status='SCHEDULED' AND starts_at>now() AND capacity>=$4 RETURNING ${entryFields}`,
        [randomUUID(), dep, user, seats],
      );
      if (!result.rowCount) throw new Error('DEPARTURE_UNAVAILABLE');
      return result.rows[0];
    });
  }
  async poll() {
    const { rows } = await this.pool
      .query(`SELECT DISTINCT e.departure_id FROM waitlist_entries e JOIN departures d ON d.id=e.departure_id LEFT JOIN waitlist_offers o ON e.id=o.entry_id
 WHERE (e.status='WAITING' AND d.seats_remaining>0 AND d.status='SCHEDULED' AND d.starts_at>now()) OR (o.status='PENDING' AND (o.expires_at<=now() OR d.status<>'SCHEDULED' OR d.starts_at<=now()))`);
    for (const row of rows) await this.offer(row.departure_id);
  }
  async offer(dep: string) {
    return this.locked(dep, async (c, n) => {
      const open = Boolean(
        (await c.query("SELECT 1 FROM departures WHERE id=$1 AND status='SCHEDULED' AND starts_at>now()", [dep]))
          .rowCount,
      );
      const expired = await c.query(
        "UPDATE waitlist_offers SET status='EXPIRED' WHERE departure_id=$1 AND status='PENDING' AND (expires_at<=now() OR NOT $2) RETURNING entry_id,seats",
        [dep, open],
      );
      for (const row of expired.rows) {
        await c.query("UPDATE waitlist_entries SET status='EXPIRED',updated_at=now() WHERE id=$1", [row.entry_id]);
        n += row.seats;
      }
      await this.seats.sync(dep, n);
      if (open) {
        const waiting = await c.query(
          "SELECT id,seats FROM waitlist_entries WHERE departure_id=$1 AND status='WAITING' ORDER BY created_at,id FOR UPDATE",
          [dep],
        );
        for (const row of waiting.rows) {
          if (row.seats > n) break;
          n = await this.seats.reserve(dep, row.seats, n);
          if (n < 0) throw new Error('SOLD_OUT');
          const offerId = randomUUID();
          const {
            rows: [offer],
          } = await c.query(
            "INSERT INTO waitlist_offers(id,entry_id,departure_id,seats,status,expires_at) VALUES($1,$2,$3,$4,'PENDING',now()+$5*interval '1 second') RETURNING expires_at",
            [offerId, row.id, dep, row.seats, this.duration],
          );
          await c.query("UPDATE waitlist_entries SET status='OFFERED',updated_at=now() WHERE id=$1", [row.id]);
          await enqueue(c, applied, 'waitlist.offer.created', dep, offerId, {
            offerId,
            entryId: row.id,
            departureId: dep,
            seats: row.seats,
            expiresAt: offer.expires_at,
          });
        }
      }
      await c.query('UPDATE departures SET seats_remaining=$2 WHERE id=$1 AND capacity>=$2', [dep, n]);
    });
  }
  async offers(a: Actor) {
    return (
      await this.pool.query(offerSelect + " AND o.status='PENDING' AND o.expires_at>now() ORDER BY o.expires_at", [
        tourist(a),
      ])
    ).rows;
  }
  async respond(a: Actor, offerId: string, accept?: { bookings: Bookings; key: string }) {
    const user = tourist(a);
    const find = async () => (await this.pool.query(offerSelect + ' AND o.id=$2', [user, id.parse(offerId)])).rows[0];
    const offer = await find();
    if (!offer) throw new Error('BOOKING_UNAVAILABLE');
    if (accept) {
      await accept.bookings.mutate(a, accept.key, {
        kind: 'create',
        departureId: offer.departureId,
        seats: offer.seats,
        offerId,
      });
    } else await this.leave(a, offer.entryId);
    return find();
  }
  async leave(a: Actor, key: string) {
    const user = tourist(a);
    const {
      rows: [entry],
    } = await this.pool.query('SELECT departure_id FROM waitlist_entries WHERE id=$1 AND user_id=$2', [
      id.parse(key),
      user,
    ]);
    if (!entry) throw new Error('BOOKING_UNAVAILABLE');
    const dep = entry.departure_id;
    return this.locked(dep, async (c, n) => {
      const {
        rows: [result],
      } = await c.query(
        "UPDATE waitlist_entries SET status='LEFT',updated_at=now() WHERE id=$1 AND status IN ('OFFERED','WAITING','LEFT') RETURNING " +
          entryFields,
        [key],
      );
      if (!result) throw new Error('OFFER_UNAVAILABLE');
      const {
        rows: [released],
      } = await c.query(
        "UPDATE waitlist_offers SET status='DECLINED' WHERE entry_id=$1 AND status='PENDING' RETURNING seats",
        [key],
      );
      if (released) {
        await c.query('UPDATE departures SET seats_remaining=seats_remaining+$2 WHERE id=$1', [dep, released.seats]);
        await this.seats.sync(dep, n + released.seats);
      }
      return result;
    });
  }
  async metrics(a: Actor) {
    if (a.role !== 'admin') throw new Error('FORBIDDEN');
    const {
      rows: [m],
    } = await this.pool.query(`
 SELECT coalesce(sum(b.total_inr) FILTER(WHERE b.status='RESCHEDULED'),0)::float8 AS retained,
 coalesce(sum(b.total_inr) FILTER(WHERE b.status='REFUNDED'),0)::float8 AS refunded,
 (SELECT coalesce(sum(seats),0)::int FROM waitlist_offers WHERE status='ACCEPTED') AS filled,
 (SELECT count(*)::int FROM departures WHERE status='CANCELLED') AS cancellations
 FROM bookings b JOIN departures d ON b.departure_id=d.id WHERE d.status='CANCELLED'`);
    const total = m.retained + m.refunded;
    return {
      retainedRevenuePct: total ? Math.round((10000 * m.retained) / total) / 100 : 0,
      seatsRefilled: m.filled,
      refundsAvoidedInr: m.retained,
      refundsIssuedInr: m.refunded,
      cancellations: m.cancellations,
      computedAt: new Date().toISOString(),
      waitlistEntries: (
        await this.pool.query('SELECT ' + entryFields + ' FROM waitlist_entries ORDER BY created_at DESC LIMIT 200')
      ).rows,
    };
  }
}
export async function consumeHold(c: PoolClient, user: string, offerId: string, dep: string, qty: number) {
  const {
    rows: [accepted],
  } = await c.query(
    `UPDATE waitlist_offers o SET status='ACCEPTED' FROM waitlist_entries e WHERE o.entry_id=e.id AND e.user_id=$1 AND o.id=$2 AND o.departure_id=$3 AND o.seats=$4 AND o.status='PENDING' AND o.expires_at>clock_timestamp() AND e.status='OFFERED' RETURNING e.id`,
    [user, offerId, dep, qty],
  );
  if (!accepted) throw new Error('OFFER_UNAVAILABLE');
  await c.query("UPDATE waitlist_entries SET status='ACCEPTED',updated_at=now() WHERE id=$1", [accepted.id]);
  await enqueue(c, applied, 'waitlist.offer.accepted', dep, offerId, {
    offerId,
    entryId: accepted.id,
    departureId: dep,
    acceptedAt: new Date().toISOString(),
  });
}
