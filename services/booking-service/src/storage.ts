import { correlate } from './trace.js';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
// OpenCode's applied migrations 001–003 store available seats directly.
export const applied = {
  remaining: 'seats_remaining',
  adjustment: 'seats_remaining=seats_remaining-$2',
  updated: '',
  checked: '',
  routing: false,
};
export const v2 = {
  remaining: 'capacity-seats_booked',
  adjustment: 'seats_booked=seats_booked+$2',
  updated: ',updated_at=now()',
  checked: ',checked_in_at=$2',
  routing: true,
};
export type Storage = typeof v2;

export async function enqueue(
  db: PoolClient,
  layout: Storage,
  type: string,
  key: string,
  aggregateId: string,
  payload: object,
  occurredAt = new Date().toISOString(),
) {
  const event = { id: randomUUID(), type, version: 1, key, occurredAt, payload };
  await correlate(event.id);
  const values: unknown[] = [event.id, type, aggregateId, event, occurredAt];
  if (layout.routing) values.push(key);
  await db.query(
    `INSERT INTO outbox_events(id,topic,aggregate_id,payload,created_at${layout.routing ? ',key' : ''}) VALUES($1,$2,$3,$4,$5${layout.routing ? ',$6' : ''})`,
    values,
  );
}
