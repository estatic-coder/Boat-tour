import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { Redis } from 'ioredis';
import { z } from 'zod';
export const event = z
  .object({
    id: z.string().uuid(),
    type: z.string(),
    version: z.number().int().positive(),
    key: z.string(),
    occurredAt: z.string(),
    payload: z.object({ departureId: z.string().uuid() }).passthrough(),
  })
  .strict();
type Event = z.infer<typeof event>;
export async function transaction<T>(db: Pool, fn: (c: PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const result = await fn(c);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export async function flush(db: Pool, send: (e: Event) => Promise<void>) {
  return transaction(db, async (c) => {
    const { rows } = await c.query(
      "SELECT payload FROM outbox_events WHERE published_at IS NULL AND payload ? 'type' ORDER BY created_at,id LIMIT 30 FOR UPDATE SKIP LOCKED",
    );
    for (const { payload } of rows) {
      const e = event.parse(payload);
      await send(e);
      await c.query('UPDATE outbox_events SET published_at=now() WHERE id=$1', [e.id]);
    }
    return rows.length;
  });
}
const templates = {
  en: [
    'Your trip was cancelled. Choose a new time or refund.',
    'Your guide has arrived.',
    'Your guide is delayed. We are checking for a replacement.',
  ],
  ml: ['യാത്ര റദ്ദാക്കി. പുതിയ സമയമോ പണം തിരികെയോ തിരഞ്ഞെടുക്കുക.', 'ഗൈഡ് എത്തി.', 'ഗൈഡ് വൈകുന്നു. മറ്റൊരു ഗൈഡിനെ അന്വേഷിക്കുന്നു.'],
  hi: [
    'यात्रा रद्द हो गई है। नया समय या रिफंड चुनें।',
    'आपका गाइड आ गया है।',
    'गाइड को देर हो रही है। हम दूसरे गाइड की तलाश कर रहे हैं।',
  ],
  fr: [
    'Sortie annulée. Choisissez un autre horaire ou un remboursement.',
    'Votre guide est arrivé.',
    'Votre guide est en retard. Nous cherchons un remplaçant.',
  ],
};
export function message(type: string, language: string) {
  const index = ['departure.cancelled', 'guide.arrived', 'alert.missing_guide'].indexOf(type);
  return (templates[language as keyof typeof templates] ?? templates.en)[index];
}
export async function deliver(db: Pool, cache: Redis, e: Event) {
  const dep = e.payload.departureId;
  return transaction(db, async (c) => {
    const seen = await c.query(
      "INSERT INTO processed_events(event_id,consumer_group) VALUES($1,'split-notifications-v2') ON CONFLICT DO NOTHING",
      [e.id],
    );
    if (!seen.rowCount) return false;
    const {
      rows: [trip],
    } = await c.query(
      "SELECT language,to_char(starts_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day FROM departures WHERE id=$1 FOR UPDATE",
      [dep],
    );
    if (!trip) return false;
    const copy = message(e.type, trip.language);
    if (copy) {
      const { rows } = await c.query(
        `SELECT DISTINCT ON (b.user_id) b.user_id,b.id,b.total_inr,g.fallback,
 (SELECT a.id FROM departures a WHERE a.id<>b.departure_id AND a.status='SCHEDULED' AND a.language=$2 AND a.starts_at>now() AND a.seats_remaining>=b.seats AND a.tour_id=(SELECT tour_id FROM departures WHERE id=$1)
 ORDER BY (a.id=g.preferred_departure_id) DESC NULLS LAST,a.starts_at LIMIT 1) AS alternative
 FROM bookings b LEFT JOIN weather_guard_preferences g ON g.booking_id=b.id WHERE b.departure_id=$1 AND b.status='CONFIRMED' ORDER BY b.user_id,b.created_at`,
        [dep, trip.language],
      );
      for (const b of rows) {
        const cancel = e.type === 'departure.cancelled';
        const preview =
          b.fallback === 'REFUND' || !b.alternative ? 'REFUND INR ' + b.total_inr : 'RESCHEDULE ' + b.alternative;
        const body = 'SIMULATION · ' + copy + (cancel ? ' ' + preview + ' /bookings/' + b.id + '/reschedule' : '');
        for (const channel of ['IN_APP', 'MOCK_SMS', 'MOCK_PUSH']) {
          await c.query(
            'INSERT INTO notifications(id,user_id,booking_id,channel,title,body) VALUES ($1,$2,$3,$4,$5,$6)',
            [randomUUID(), b.user_id, b.id, channel, 'SIMULATION · Kerala Excursions', body],
          );
        }
      }
    }
    if (e.type !== 'pickup.location.updated') await cache.del('departures:' + trip.day);
    if (e.type === 'pickup.location.updated') await cache.set('gps:' + dep, JSON.stringify(e.payload), 'EX', 3600);
    // At-least-once delivery. Redis suppresses duplicates after a DB retry.
    await cache.eval(
      "if redis.call('SET',KEYS[1],'1','NX','EX',86400) then redis.call('PUBLISH',ARGV[1],ARGV[2]) end",
      1,
      'forwarded:' + e.id,
      'events:' + dep,
      JSON.stringify(e),
    );
    return true;
  });
}
