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
  ) {}
  async verify(actor: Actor, qrPayload: string, departureId?: string) {
    if (actor.role !== 'admin' && actor.role !== 'guide') throw new Error('FORBIDDEN');
    const decoded = this.codec.verify(qrPayload, departureId);
    if (typeof decoded === 'string') return { valid: false, outcome: decoded };
    return this.inspect(actor, decoded.ticketId, departureId, decoded);
  }
  async checkIn(actor: Actor, id: string, departureId?: string) {
    return this.inspect(actor, id, departureId);
  }
  private async inspect(actor: Actor, id: string, departureId?: string, proof?: Ticket) {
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
      const result = outcome(pass, departureId);
      const { ticketId, bookingId, seats, guideId } = pass;
      const response = { valid: result === 'VALID', outcome: result, ticketId, bookingId, seats };
      if (proof || !response.valid) {
        await client.query('ROLLBACK');
        return response;
      }
      if (!guideId) throw new Error('GUIDE_REQUIRED');
      const checkedInAt = new Date().toISOString();
      const ticket = await client.query(
        "UPDATE tickets SET status='USED',checked_in_at=$2 WHERE id=$1 AND status='ACTIVE' AND expires_at>$2",
        [id, checkedInAt],
      );
      if (!ticket.rowCount) throw new Error('EXPIRED');
      const booking = await client.query(
        "UPDATE bookings SET status='CHECKED_IN',updated_at=$2 WHERE id=$1 AND status='CONFIRMED'",
        [bookingId, checkedInAt],
      );
      if (!booking.rowCount) throw new Error('NOT_CONFIRMED');
      const event = {
        id: randomUUID(),
        type: 'ticket.checked_in',
        version: 1,
        key: pass.departureId,
        occurredAt: checkedInAt,
        payload: { ticketId, bookingId, departureId: pass.departureId, guideId, checkedInAt },
      };
      await client.query(
        "INSERT INTO audit_logs(id,actor_id,actor_role,action,target_type,target_id,metadata,created_at) VALUES($1,$2,$3,$4,'ticket',$5,$6,$7)",
        [randomUUID(), actor.id, actor.role, event.type, id, event.payload, checkedInAt],
      );
      await client.query(
        'INSERT INTO outbox_events(id,topic,key,aggregate_id,payload,created_at) VALUES($1,$2,$3,$4,$5,$6)',
        [event.id, event.type, event.key, id, event, checkedInAt],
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
