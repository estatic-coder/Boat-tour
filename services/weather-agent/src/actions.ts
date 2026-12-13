import { correlate } from './trace.js';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
export async function cancel(
  c: PoolClient,
  departureId: string,
  decisionId: string,
  reason: string,
  triggeredBy: string,
) {
  const updated = await c.query(
    "UPDATE departures SET status='CANCELLED' WHERE id=$1 AND status='SCHEDULED' RETURNING id",
    [departureId],
  );
  if (!updated.rowCount) return false;
  const bookings = await c.query("SELECT id FROM bookings WHERE departure_id=$1 AND status='CONFIRMED'", [departureId]);
  const payload = {
    departureId,
    reason,
    triggeredBy,
    aiDecisionId: decisionId,
    affectedBookingIds: bookings.rows.map((b) => b.id),
  };
  const e = {
    id: randomUUID(),
    type: 'departure.cancelled',
    version: 1,
    key: departureId,
    occurredAt: new Date().toISOString(),
    payload,
  };
  await correlate(e.id);
  await c.query('INSERT INTO outbox_events(id,topic,aggregate_id,payload) VALUES($1,$2,$3,$4)', [
    e.id,
    e.type,
    departureId,
    e,
  ]);
  return true;
}
