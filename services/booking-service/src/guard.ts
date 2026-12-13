import { z } from 'zod';
import type { Pool } from 'pg';
import type { Actor } from './checkin.js';

const uuid = z.string().uuid();
const preference = z
  .object({
    fallback: z.enum(['REFUND', 'RESCHEDULE']),
    preferredDepartureId: uuid.optional(),
  })
  .strict()
  .refine((p) => p.fallback === 'RESCHEDULE' || !p.preferredDepartureId);

// Saving a preference has no payment, reservation or cancellation capability.
export async function saveGuard(db: Pool, actor: Actor, bookingId: string, input: unknown) {
  if (actor.role !== 'tourist') throw new Error('FORBIDDEN');
  const { fallback, preferredDepartureId } = preference.parse(input);
  const {
    rows: [saved],
  } = await db.query(
    `
 INSERT INTO weather_guard_preferences(booking_id,user_id,fallback,preferred_departure_id,updated_at)
 SELECT b.id,b.user_id,$3,$4,now() FROM bookings b
 WHERE b.id=$1 AND b.user_id=$2 AND b.status='CONFIRMED'
 AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM departures d WHERE d.id=$4 AND d.id<>b.departure_id AND d.status='SCHEDULED'))
 ON CONFLICT(booking_id) DO UPDATE SET fallback=EXCLUDED.fallback,preferred_departure_id=EXCLUDED.preferred_departure_id,updated_at=now()
 WHERE weather_guard_preferences.user_id=EXCLUDED.user_id
 RETURNING booking_id AS "bookingId",user_id AS "userId",fallback,preferred_departure_id AS "preferredDepartureId",updated_at AS "updatedAt"`,
    [uuid.parse(bookingId), actor.id, fallback, preferredDepartureId ?? null],
  );
  if (!saved) throw new Error('BOOKING_UNAVAILABLE');
  return saved;
}
