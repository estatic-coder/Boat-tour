import { z } from 'zod';
const scan = z
  .object({
    ticketId: z.string().uuid(),
    departureId: z.string().uuid(),
    kid: z.string().regex(/^[a-f0-9]{16}$/),
    signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
    checkedInAt: z.string().datetime({ offset: true }),
  })
  .strict();
import { applied, enqueue } from './storage.js';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Redis } from 'ioredis';
import type { TicketCodec, Ticket } from './ticket.js';

export interface Actor {
  id: string;
  role: 'guide' | 'admin' | 'tourist';
}
interface StoredPass extends Ticket {
  bookingId: string;
  seats: number;
  status: 'ACTIVE' | 'REVOKED' | 'USED' | 'EXPIRED';
  cancelled: boolean;
  guideId: string | null;
  assignedUser: string | null;
}

export function outcome(pass: StoredPass, departureId?: string, now = Date.now()) {
  if (departureId && departureId !== pass.departureId) return 'WRONG_DEPARTURE';
  if (pass.cancelled) return 'CANCELLED_DEPARTURE';
  if (pass.status === 'USED') return 'ALREADY_CHECKED_IN';
  if (pass.status === 'EXPIRED' || pass.exp * 1000 <= now) return 'EXPIRED';
  if (pass.status !== 'ACTIVE') return 'INVALID';
  return 'VALID';
}

export class TicketService {
  constructor(
    private db: Pool,
    private redis: Redis,
    private codec: TicketCodec,
    private layout = applied,
  ) {}
  publicKey() {
    return this.codec.publicKey();
  }
  async bundle(a: Actor, dep?: string) {
    if (a.role === 'tourist') throw new Error('FORBIDDEN');
    const { rows } = await this.db.query(
      `
 SELECT d.guide_id AS "guideId",d.id AS "departureId",t.title AS "tourTitle",d.starts_at AS "startsAt",
 json_build_object('id',t.id,'name',t.pickup_point_name,'lat',t.pickup_lat,'lng',t.pickup_lng) AS "pickupPoint",
 coalesce((SELECT json_agg(json_build_object('ticketId',k.id,'bookingId',b.id,'seats',b.seats)) FROM bookings b JOIN tickets k ON k.booking_id=b.id WHERE b.departure_id=d.id AND b.status='CONFIRMED' AND k.status='ACTIVE'),'[]'::json) AS tickets
 FROM departures d JOIN guides g ON d.guide_id=g.id JOIN tours t ON t.id=d.tour_id
 WHERE ($1='admin' OR g.user_id=$2) AND ($3::uuid IS NULL OR d.id=$3) AND d.status='SCHEDULED' AND d.ends_at>now() ORDER BY d.starts_at`,
      [a.role, a.id, z.string().uuid().optional().parse(dep)],
    );
    if (dep && !rows.length) throw new Error('FORBIDDEN');
    return {
      guideId: rows[0]?.guideId ?? a.id,
      ...this.publicKey(),
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      manifest: rows.map((r) => ({
        departureId: r.departureId,
        tourTitle: r.tourTitle,
        startsAt: r.startsAt,
        pickupPoint: r.pickupPoint,
        tickets: r.tickets,
      })),
    };
  }
  async sync(actor: Actor, body: unknown) {
    if (actor.role === 'tourist') throw new Error('FORBIDDEN');
    const { deviceId, entries } = z
      .object({ deviceId: z.string().min(1).max(100), entries: z.array(z.unknown()).max(500) })
      .parse(body);
    const results = [];
    for (const input of entries) {
      const parsed = scan.safeParse(input);
      const ticketId = z.object({ ticketId: z.string().max(64) }).safeParse(input).data?.ticketId ?? '';
      if (!parsed.success || Date.parse(parsed.data.checkedInAt) > Date.now() + 60000) {
        results.push({ ticketId, outcome: 'INVALID_SIGNATURE' });
        continue;
      }
      const item = parsed.data;
      try {
        const r = await this.inspect(actor, ticketId, item.departureId, undefined, { ...item, deviceId });
        const status = r.valid
          ? 'ACCEPTED'
          : r.outcome === 'ALREADY_CHECKED_IN'
            ? 'DUPLICATE'
            : r.outcome === 'EXPIRED'
              ? 'EXPIRED'
              : r.outcome === 'UNKNOWN_TICKET'
                ? 'UNKNOWN_TICKET'
                : 'INVALID_SIGNATURE';
        results.push({ ticketId, outcome: status });
      } catch (error) {
        if (
          error instanceof Error &&
          ['FORBIDDEN', 'EXPIRED', 'NOT_CONFIRMED', 'GUIDE_REQUIRED'].includes(error.message)
        )
          results.push({ ticketId, outcome: error.message === 'EXPIRED' ? 'EXPIRED' : 'INVALID_SIGNATURE' });
        else throw error;
      }
    }
    return { results, syncedAt: new Date().toISOString() };
  }

  async verify(actor: Actor, qrPayload: string, departureId?: string) {
    if (actor.role !== 'admin' && actor.role !== 'guide') throw new Error('FORBIDDEN');
    const decoded = this.codec.verify(qrPayload, departureId);
    if (typeof decoded === 'string') return { valid: false, outcome: decoded };
    return this.inspect(actor, decoded.ticketId, departureId, decoded);
  }
  async checkIn(actor: Actor, id: string, departureId?: string) {
    return this.inspect(actor, id, departureId);
  }
  private async inspect(
    actor: Actor,
    id: string,
    departureId?: string,
    proof?: Ticket,
    offline?: z.infer<typeof scan> & { deviceId: string },
  ) {
    if (actor.role !== 'admin' && actor.role !== 'guide') throw new Error('FORBIDDEN');
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [pass],
      } = await client.query<StoredPass>(
        `
 SELECT t.id AS "ticketId", t.booking_id AS "bookingId", t.departure_id AS "departureId",
 t.status, t.nonce, t.hmac_sig AS sig, floor(extract(epoch from t.expires_at))::int8::float8 AS exp,
 b.seats, d.status='CANCELLED' AS cancelled, d.guide_id AS "guideId", g.user_id AS "assignedUser"
 FROM tickets t JOIN bookings b ON b.id=t.booking_id
 JOIN departures d ON d.id=t.departure_id LEFT JOIN guides g ON g.id=d.guide_id
 WHERE t.id=$1 FOR UPDATE OF d,b,t`,
        [id],
      );
      if (!pass && offline) {
        await client.query('ROLLBACK');
        return { valid: false, outcome: 'UNKNOWN_TICKET' };
      }
      if (
        !pass ||
        (proof &&
          (proof.sig !== pass.sig ||
            proof.nonce !== pass.nonce ||
            proof.departureId !== pass.departureId ||
            proof.exp !== pass.exp))
      ) {
        await client.query('ROLLBACK');
        return { valid: false, outcome: 'INVALID' };
      }
      if (actor.role === 'guide' && actor.id !== pass.assignedUser) throw new Error('FORBIDDEN');
      let result = outcome(pass, departureId);
      if (offline) {
        const { ticketId, departureId, exp, nonce } = pass;
        const sig = offline.kid + '.' + offline.signature;
        const evidence = this.codec.verify(
          this.codec.encode({ ticketId, departureId, exp, nonce, sig }),
          offline.departureId,
        );
        if (sig !== pass.sig || (typeof evidence === 'string' && evidence !== 'EXPIRED')) result = 'INVALID';
        const status =
          result === 'VALID'
            ? 'ACCEPTED'
            : result === 'ALREADY_CHECKED_IN'
              ? 'DUPLICATE'
              : result === 'EXPIRED'
                ? 'EXPIRED'
                : 'INVALID_SIGNATURE';
        await client.query(
          'INSERT INTO offline_checkin_queue_log(id,device_id,ticket_id,departure_id,kid,outcome,device_checked_in_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [randomUUID(), offline.deviceId, id, departureId, offline.kid, status, offline.checkedInAt],
        );
      }
      const { ticketId, bookingId, seats, guideId } = pass;
      const response = { valid: result === 'VALID', outcome: result, ticketId, bookingId, seats };
      if (proof || !response.valid) {
        await client.query(offline ? 'COMMIT' : 'ROLLBACK');
        return response;
      }
      if (!guideId) throw new Error('GUIDE_REQUIRED');
      const checkedInAt = new Date().toISOString();
      const ticket = await client.query(
        `UPDATE tickets SET status='USED'${this.layout.checked} WHERE id=$1 AND status='ACTIVE' AND expires_at>$2`,
        [id, checkedInAt],
      );
      if (!ticket.rowCount) throw new Error('EXPIRED');
      const booking = await client.query(
        `UPDATE bookings SET status='CHECKED_IN'${this.layout.updated} WHERE id=$1 AND status='CONFIRMED'`,
        [bookingId],
      );
      if (!booking.rowCount) throw new Error('NOT_CONFIRMED');
      const payload = { ticketId, bookingId, departureId: pass.departureId, guideId, checkedInAt };
      await enqueue(client, this.layout, 'ticket.checked_in', pass.departureId, id, payload, checkedInAt);
      await client.query(
        "INSERT INTO audit_logs(id,actor_id,actor_role,action,target_type,target_id,metadata,created_at) VALUES($1,$2,$3,$4,'ticket',$5,$6,$7)",
        [randomUUID(), actor.id, actor.role, 'ticket.checked_in', id, payload, checkedInAt],
      );
      await client.query('COMMIT');
      // The marker is a cache. A cache outage cannot undo a committed check-in.
      await this.redis
        .set('qr:used:' + id, '1', 'EXAT', pass.exp + 3600)
        .catch(() => console.warn('QR marker unavailable'));
      return response;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
