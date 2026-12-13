import { Waitlist, consumeHold } from './waitlist.js';
import { saveGuard } from './guard.js';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import type { Actor } from './checkin.js';
import type { TicketCodec } from './ticket.js';
import { Seats, SoldOut } from './seats.js';
import type { PaymentProvider } from './payment.js';
import { once, type ReceiptStore } from './replay.js';
import { enqueue, applied } from './storage.js';

const id = z
  .string()
  .uuid()
  .transform((s) => s.toLowerCase());
const reason = z.string().max(1000).optional();
export const commands = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('create'),
      offerId: id.optional(),
      departureId: id,
      seats: z.number().int().min(1).max(8),
      paymentMethod: z.enum(['MOCK_UPI', 'MOCK_CARD']).default('MOCK_UPI'),
    })
    .strict(),
  z
    .object({ kind: z.literal('move'), bookingId: id, targetDepartureId: id, reason, confirm: z.literal(true) })
    .strict(),
  z.object({ kind: z.literal('refund'), bookingId: id, reason, confirm: z.literal(true) }).strict(),
]);
type Command = z.infer<typeof commands>;
interface Booking {
  id: string;
  userId: string;
  departureId: string;
  seats: number;
  totalInr: number;
  currency: 'INR';
  status: string;
  createdAt: string;
  updatedAt: string;
  idempotencyKey?: string;
  ticket?: {
    ticketId: string;
    bookingId: string;
    departureId: string;
    status: string;
    expiresAt: string;
    qrPayload?: string;
  };
}
interface Departure {
  id: string;
  remaining: number;
  price: number;
  ends: Date;
  bookable: boolean;
  status: string;
  day: string;
}
interface State {
  reserved?: { id: string; qty: number };
  released?: string;
  days: string[];
}

export class Bookings {
  constructor(
    private pool: Pool,
    private seats: Seats,
    private codec: TicketCodec,
    private provider: PaymentProvider,
    private layout = applied,
  ) {
    this.waitlist = new Waitlist(pool, seats);
  }

  guard(actor: Actor, bookingId: string, input: unknown) {
    return saveGuard(this.pool, actor, bookingId, input);
  }
  readonly waitlist: Waitlist;
  async list(actor: Actor, query: unknown) {
    if (actor.role === 'guide') throw new Error('FORBIDDEN');
    const { status, page, pageSize } = z
      .object({
        status: z.enum(['PENDING', 'CONFIRMED', 'CHECKED_IN', 'CANCELLED', 'RESCHEDULED', 'REFUNDED']).optional(),
        page: z.coerce.number().int().min(1).max(2147483647).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
      })
      .strict()
      .parse(query);
    return this.read(actor, { status, limit: pageSize, offset: (page - 1) * pageSize });
  }

  async detail(actor: Actor, bookingId: string) {
    if (actor.role === 'guide') throw new Error('FORBIDDEN');
    const [booking] = await this.read(actor, { bookingId: id.parse(bookingId), limit: 1 });
    if (!booking) throw new Error('BOOKING_UNAVAILABLE');
    return booking;
  }

  async ticket(actor: Actor, ticketId: string) {
    const [booking] = await this.read(actor, { ticketId: id.parse(ticketId), limit: 1 });
    if (!booking?.ticket) throw new Error('TICKET_UNAVAILABLE');
    return booking.ticket;
  }

  private async read(
    actor: Actor,
    filter: { bookingId?: string; ticketId?: string; status?: string; limit: number; offset?: number },
  ) {
    // Restrict access in SQL. Admins can inspect bookings without receiving
    // another traveller's pass. List pages omit the pass entirely.
    const owner = actor.role === 'admin' && !filter.ticketId ? null : actor.id;
    const includeTicket = Boolean(filter.ticketId || filter.bookingId);
    const { rows } = await this.pool.query<Booking & { nonce: string | null; sig: string | null }>(
      `
      SELECT b.id, b.user_id AS "userId", b.departure_id AS "departureId", b.seats,
        b.total_inr AS "totalInr", 'INR' AS currency, b.status, b.created_at AS "createdAt",
        ${this.layout.updated ? 'b.updated_at' : 'b.created_at'} AS "updatedAt",
        CASE WHEN b.user_id=$6 AND $7 THEN t.nonce END AS nonce,
        CASE WHEN b.user_id=$6 AND $7 THEN t.hmac_sig END AS sig,
        CASE WHEN t.id IS NOT NULL AND $7 THEN json_build_object(
          'ticketId',t.id,'bookingId',b.id,'departureId',b.departure_id,
          'expiresAt',t.expires_at,'status',CASE
          WHEN t.status='ACTIVE' AND d.status='CANCELLED' THEN 'REVOKED'
          WHEN t.status='ACTIVE' AND t.expires_at<=now() THEN 'EXPIRED'
          ELSE t.status END) END AS ticket
      FROM bookings b JOIN departures d ON d.id=b.departure_id
      LEFT JOIN tickets t ON t.booking_id=b.id
      WHERE ($1::uuid IS NULL OR b.user_id=$1)
        AND ($2::uuid IS NULL OR b.id=$2) AND ($3::uuid IS NULL OR t.id=$3)
        AND ($4::text IS NULL OR b.status=$4)
      ORDER BY b.created_at DESC,b.id LIMIT $5 OFFSET $8`,
      [
        owner,
        filter.bookingId,
        filter.ticketId,
        filter.status,
        filter.limit,
        actor.id,
        includeTicket,
        filter.offset ?? 0,
      ],
    );
    return rows.map(({ nonce, sig, ...booking }) => {
      const ticket = booking.ticket;
      if (ticket) {
        ticket.expiresAt = new Date(ticket.expiresAt).toISOString();
        if (nonce && sig && ticket.status === 'ACTIVE' && booking.status === 'CONFIRMED') {
          ticket.qrPayload = this.codec.encode({
            ticketId: ticket.ticketId,
            departureId: ticket.departureId,
            exp: Math.floor(Date.parse(ticket.expiresAt) / 1000),
            nonce,
            sig,
          });
        }
      }
      return booking;
    });
  }

  private async restore(db: PoolClient, b: Booking) {
    if (b.ticket?.status === 'ACTIVE') {
      const {
        rows: [row],
      } = await db.query<{ nonce: string; sig: string }>('SELECT nonce,hmac_sig AS sig FROM tickets WHERE id=$1', [
        b.ticket.ticketId,
      ]);
      b.ticket.qrPayload = this.codec.encode({
        ticketId: b.ticket.ticketId,
        departureId: b.departureId,
        exp: Math.floor(Date.parse(b.ticket.expiresAt) / 1000),
        ...row,
      });
    }
    return b;
  }

  // The immutable audit entry uses the request UUID as its primary key.
  // Never copy the bearer pass into a log. Rebuild it from the ticket row.
  private receipts(db: PoolClient, actor: Actor): ReceiptStore<Booking> {
    return {
      lock: async (key) => {
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
        const {
          rows: [row],
        } = await db.query<{ metadata: { digest: string; response: Booking } }>(
          "SELECT metadata FROM audit_logs WHERE id=$1 AND action='booking.receipt'",
          [key],
        );
        return row?.metadata;
      },
      store: async (key, { digest, response }) => {
        const snapshot = structuredClone(response);
        if (snapshot.ticket) delete snapshot.ticket.qrPayload;
        await db.query(
          "INSERT INTO audit_logs(id,actor_id,actor_role,action,target_type,target_id,metadata,created_at) VALUES($1,$2,$3,'booking.receipt','booking',$4,$5,now())",
          [key, actor.id, actor.role, response.id, { digest, response: snapshot }],
        );
      },
    };
  }

  async mutate(actor: Actor, header: string, input: unknown) {
    if (actor.role !== 'tourist') throw new Error('FORBIDDEN');
    if (
      z.object({ kind: z.enum(['move', 'refund']) }).safeParse(input).success &&
      !z.object({ confirm: z.literal(true) }).safeParse(input).success
    )
      throw new Error('CONFIRMATION_REQUIRED');
    const cmd = commands.parse(input);
    const db = await this.pool.connect();
    const state: State = { days: [] };
    let committing = false;
    let discard = false;
    try {
      await db.query('BEGIN');
      const booking = await once(this.receipts(db, actor), header, actor.id, cmd.kind, cmd, (key) =>
        this.execute(db, actor, key, cmd, state),
      );
      await this.restore(db, booking);
      committing = true;
      await db.query('COMMIT');
      await this.seats.clearDays(state.days).catch(() => console.warn('Departure cache invalidation pending'));
      return booking;
    } catch (error) {
      // Compensate while row locks are held. If commit acknowledgement was lost,
      // invalidate and let the next request rebuild from durable state.
      const reservation = state.reserved;
      try {
        if (reservation) {
          if (committing) await this.seats.invalidate(reservation.id);
          else await this.seats.release(reservation.id, reservation.qty);
        }
        if (state.released) await this.seats.invalidate(state.released);
      } catch {
        console.warn('Seat cache reconciliation pending');
      }
      try {
        await db.query('ROLLBACK');
        if (!committing && !(error instanceof z.ZodError)) {
          await db.query(
            "INSERT INTO audit_logs(id,actor_id,actor_role,action,target_type,target_id,metadata,created_at) VALUES($1,$2,$3,'booking.failed',$6,$4,$5,now())",
            [
              randomUUID(),
              actor.id,
              actor.role,
              cmd.kind === 'create' ? cmd.departureId : cmd.bookingId,
              {
                operation: cmd.kind,
                reason:
                  error instanceof SoldOut
                    ? 'SOLD_OUT'
                    : error instanceof Error && error.message === 'PAYMENT_FAILED'
                      ? 'PAYMENT_FAILED'
                      : 'REJECTED',
              },
              cmd.kind === 'create' ? 'departure' : 'booking',
            ],
          );
        }
      } catch {
        discard = true;
        console.warn('Booking rollback or failure audit unavailable');
      }
      throw error;
    } finally {
      db.release(discard);
    }
  }

  private async execute(db: PoolClient, actor: Actor, key: string, cmd: Command, state: State): Promise<Booking> {
    const old =
      cmd.kind === 'create'
        ? undefined
        : (
            await db.query<{ id: string; departure_id: string; seats: number; total_inr: number; created_at: Date }>(
              "SELECT id,departure_id,seats,total_inr,created_at FROM bookings WHERE id=$1 AND user_id=$2 AND status='CONFIRMED' FOR UPDATE",
              [cmd.bookingId, actor.id],
            )
          ).rows[0];
    if (cmd.kind !== 'create' && !old) throw new Error('BOOKING_UNAVAILABLE');
    const target = cmd.kind === 'create' ? cmd.departureId : cmd.kind === 'move' ? cmd.targetDepartureId : undefined;
    if (target && old?.departure_id === target) throw new Error('SAME_DEPARTURE');
    const ids = [target, old?.departure_id].filter(Boolean);
    const { rows } = await db.query<Departure>(
      `
 SELECT d.id,${this.layout.remaining} AS remaining,t.price_inr AS price,d.status,
 d.ends_at AS ends, d.status='SCHEDULED' AND d.starts_at>clock_timestamp() AS bookable,
 to_char(d.starts_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day
 FROM departures d JOIN tours t ON t.id=d.tour_id WHERE d.id=ANY($1::uuid[]) ORDER BY d.id FOR UPDATE OF d`,
      [ids],
    );
    const next = rows.find((r) => r.id === target);
    const previous = rows.find((r) => r.id === old?.departure_id);
    if (old && previous?.status !== 'CANCELLED') throw new Error('NOT_CANCELLED');
    if (target && !next?.bookable) throw new Error('DEPARTURE_UNAVAILABLE');
    const seats = cmd.kind === 'create' ? cmd.seats : old!.seats;
    const total = next ? next.price * seats : 0;
    const difference = total - (old?.total_inr ?? 0);
    const now = new Date().toISOString();
    state.days = rows.map((r) => r.day);
    const held = cmd.kind === 'create' ? cmd.offerId : undefined;
    if (next && held) await consumeHold(db, actor.id, held, next.id, seats);
    else if (next) {
      await this.seats.sync(next.id, next.remaining);
      if ((await this.seats.reserve(next.id, seats, next.remaining)) < 0) throw new SoldOut();
      state.reserved = { id: next.id, qty: seats };
      await db.query(`UPDATE departures SET ${this.layout.adjustment} WHERE id=$1`, [next.id, seats]);
    }
    if (old && previous && cmd.kind !== 'create') {
      const status = next ? 'RESCHEDULED' : 'REFUNDED';
      await db.query(`UPDATE bookings SET status=$2${this.layout.updated} WHERE id=$1`, [old.id, status]);
      await db.query("UPDATE tickets SET status='REVOKED' WHERE booking_id=$1 AND status='ACTIVE'", [old.id]);
      await db.query(`UPDATE departures SET ${this.layout.adjustment} WHERE id=$1`, [previous.id, -seats]);
      state.released = previous.id;
      await this.seats.sync(previous.id, previous.remaining);
      await this.seats.release(previous.id, seats);
      const refundInr = Math.max(0, -difference);
      const reason = cmd.reason ?? status;
      if (refundInr || !next) {
        this.provider.refund(key, refundInr);
        await db.query(
          "INSERT INTO refunds(id,booking_id,amount_inr,reason,status,idempotency_key,created_at) VALUES($1,$2,$3,$4,'COMPLETED',$5,$6)",
          [randomUUID(), old.id, refundInr, reason, key, now],
        );
      }
      await enqueue(db, this.layout, 'booking.cancelled', previous.id, old.id, {
        bookingId: old.id,
        departureId: previous.id,
        reason,
        refundInr,
      });
      if (!next)
        return {
          id: old.id,
          userId: actor.id,
          departureId: previous.id,
          seats,
          totalInr: old.total_inr,
          currency: 'INR',
          status,
          idempotencyKey: key,
          createdAt: old.created_at.toISOString(),
          updatedAt: now,
        };
    }
    if (!next) throw new Error('DEPARTURE_UNAVAILABLE');
    const bookingId = randomUUID();
    const departureId = next.id;
    const method = cmd.kind === 'create' ? cmd.paymentMethod : 'MOCK_UPI';
    const ticket = this.codec.issue(departureId, next.ends);
    const expiresAt = new Date(ticket.exp * 1000).toISOString();
    const { ticketId } = ticket;
    await db.query(
      `INSERT INTO bookings(id,departure_id,user_id,seats,total_inr,status,idempotency_key,rescheduled_from_booking_id,created_at${this.layout.updated ? ',updated_at' : ''}) VALUES($1,$2,$3,$4,$5,'CONFIRMED',$6,$7,$8${this.layout.updated ? ',$8' : ''})`,
      [bookingId, departureId, actor.id, seats, total, key, old?.id, now],
    );
    const charge = Math.max(0, difference);
    const paymentRef = this.provider.capture(key, charge, method);
    await db.query(
      "INSERT INTO payments(id,booking_id,amount_inr,method,status,idempotency_key,created_at) VALUES($1,$2,$3,$4,'CAPTURED',$5,$6)",
      [randomUUID(), bookingId, charge, method, key, now],
    );
    await db.query(
      "INSERT INTO tickets(id,booking_id,departure_id,nonce,hmac_sig,status,expires_at) VALUES($1,$2,$3,$4,$5,'ACTIVE',$6)",
      [ticketId, bookingId, departureId, ticket.nonce, ticket.sig, expiresAt],
    );
    await enqueue(db, this.layout, 'seat.booked', departureId, bookingId, {
      bookingId,
      departureId,
      seatsReserved: seats,
      seatsRemaining: held ? next.remaining : next.remaining - seats,
      source: 'WEB',
    });
    await enqueue(db, this.layout, 'booking.confirmed', departureId, bookingId, {
      bookingId,
      departureId,
      userId: actor.id,
      ticketId,
      seats,
      totalInr: total,
      paymentRef,
    });
    return {
      id: bookingId,
      userId: actor.id,
      departureId,
      seats,
      totalInr: total,
      currency: 'INR',
      status: 'CONFIRMED',
      idempotencyKey: key,
      createdAt: now,
      updatedAt: now,
      ticket: { ticketId, bookingId, departureId, expiresAt, status: 'ACTIVE' },
    };
  }
}
