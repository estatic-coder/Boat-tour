import { Channels } from './channels.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { deliver, flush } from './events.js';
test('relay retries after failure and concurrent duplicate delivery has one durable effect', async () => {
  if (!process.env.TEST_DB_PASSWORD || !process.env.TEST_REDIS_URL || !process.env.TEST_DB_PORT)
    throw Error('Use integration.sh');
  const db = new Pool({
    user: 'postgres',
    database: 'booking_test',
    host: '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT),
    password: process.env.TEST_DB_PASSWORD,
  });
  const cache = new Redis(process.env.TEST_REDIS_URL);
  try {
    const dep = '44444444-4444-4444-8444-444444444401';
    const e = {
      id: randomUUID(),
      key: dep,
      type: 'guide.arrived',
      version: 1,
      occurredAt: new Date().toISOString(),
      payload: { departureId: dep },
    };
    await db.query('INSERT INTO outbox_events(id,topic,aggregate_id,payload) VALUES($1,$2,$3,$4)', [
      e.id,
      e.type,
      dep,
      e,
    ]);
    await assert.rejects(
      flush(db, async () => {
        throw Error('broker unavailable');
      }),
      /broker unavailable/,
    );
    assert.equal(
      (await db.query('SELECT published_at FROM outbox_events WHERE id=$1', [e.id])).rows[0].published_at,
      null,
    );
    const {
      rows: [date],
    } = await db.query(
      "SELECT to_char(starts_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day FROM departures WHERE id=$1",
      [dep],
    );
    await cache.set('departures:' + date.day, 'old');
    assert.equal(
      await flush(db, async (msg) => {
        const effects = await Promise.all([deliver(db, cache, msg), deliver(db, cache, msg)]);
        assert.equal(effects.filter(Boolean).length, 1);
      }),
      1,
    );
    const sinks = new Channels();
    await sinks.drain(db);
    await sinks.drain(db);
    await sinks.close();
    assert.equal((await db.query("SELECT count(*)::int n FROM notifications WHERE channel='MOCK_PUSH'")).rows[0].n, 1);
    assert.equal(await cache.exists('departures:' + date.day), 0);
    assert.equal(await flush(db, async () => assert.fail()), 0);
    assert.equal((await db.query("SELECT count(*)::int n FROM notifications WHERE channel='IN_APP'")).rows[0].n, 1);
  } finally {
    cache.disconnect();
    await db.end();
  }
});
