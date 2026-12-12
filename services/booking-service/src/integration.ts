import { NestFactory } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { Api } from './api.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { Bookings } from './bookings.js';
import { TicketService } from './checkin.js';
import { Seats, SoldOut } from './seats.js';
import { TicketCodec } from './ticket.js';
import { MockProvider } from './payment.js';

test('OpenCode SQL fixtures in isolated Compose', async (t) => {
  if (!process.env.TEST_DB_PORT || !process.env.TEST_REDIS_URL || !process.env.TEST_DB_PASSWORD)
    throw new Error('Run integration.sh');
  const db = new Pool({
    host: '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT),
    user: 'postgres',
    database: 'booking_test',
    password: process.env.TEST_DB_PASSWORD,
  });
  const cache = new Redis(process.env.TEST_REDIS_URL);
  t.after(async () => {
    cache.disconnect();
    await db.end();
  });
  const layout = {
    remaining: 'seats_remaining',
    adjustment: 'seats_remaining=seats_remaining-$2',
    updated: '',
    checked: '',
    routing: false,
  };
  const codec = new TicketCodec(randomBytes(32).toString('hex'));
  const failKey = randomUUID();
  const service = new Bookings(db, new Seats(cache), codec, new MockProvider((k) => k === failKey), layout);
  const tickets = new TicketService(db, cache, codec, layout);
  const actor = { id: '11111111-1111-4111-8111-111111111101', role: 'tourist' as const };
  const admin = { id: '11111111-1111-4111-8111-111111111301', role: 'admin' as const };
  const dep = (n: number) => '44444444-4444-4444-8444-44444444440' + n;
  const create = (n: number, key: string = randomUUID(), seats = 1) =>
    service.mutate(actor, key, { kind: 'create', departureId: dep(n), seats });
  const count = async (sql: string) => Number((await db.query('SELECT count(*) FROM ' + sql)).rows[0].count);
  const check = async (n: number, expected: number) => {
    assert.equal(
      (await db.query('SELECT seats_remaining FROM departures WHERE id=$1', [dep(n)])).rows[0].seats_remaining,
      expected,
    );
    assert.equal(await cache.get('seats:' + dep(n)), String(expected));
  };
  await db.query("UPDATE departures SET starts_at=now()+interval '1 day', ends_at=now()+interval '2 days'");
  await t.test('50 requests for two seats leave both stores at zero', async () => {
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => create(5)));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
    assert.equal(results.filter((r) => r.status === 'rejected' && r.reason instanceof SoldOut).length, 48);
    await check(5, 0);
    assert.equal(await count('payments'), 2);
    assert.equal(await count('outbox_events'), 4);
  });
  await t.test('payment rollback and failure audit', async () => {
    const before = await count('bookings');
    await assert.rejects(create(2, failKey, 2), /PAYMENT_FAILED/);
    await check(2, 11);
    assert.equal(await count('bookings'), before);
    assert.equal(await count("audit_logs WHERE metadata->>'reason'='PAYMENT_FAILED'"), 1);
  });
  await t.test('concurrent payment replay and one check-in', async () => {
    const key = randomUUID();
    const attempts = await Promise.all(Array.from({ length: 10 }, () => create(2, key)));
    const b = attempts[0];
    for (const result of attempts) assert.deepEqual(result, b);
    await assert.rejects(create(2, key, 2), /IDEMPOTENCY_CONFLICT/);
    await check(2, 10);
    assert.equal(await count('payments'), 3);
    const ticket = b.ticket!;
    assert.equal((await tickets.verify(admin, ticket.qrPayload!)).valid, true);
    const scans = await Promise.all(Array.from({ length: 10 }, () => tickets.checkIn(admin, ticket.ticketId)));
    assert.equal(scans.filter((r) => r.valid).length, 1);
    assert.equal(scans.filter((r) => r.outcome === 'ALREADY_CHECKED_IN').length, 9);
    assert.equal(await cache.get('qr:used:' + ticket.ticketId), '1');
    assert.equal(await count("outbox_events WHERE topic='ticket.checked_in'"), 1);
    assert.equal(await count("audit_logs WHERE action='ticket.checked_in'"), 1);
    assert.deepEqual(await create(2, key), b);
  });
  await t.test('reschedule conserves seats, refunds difference, and replays once', async () => {
    const b = await create(1, randomUUID(), 2);
    await db.query("UPDATE departures SET status='CANCELLED' WHERE id=$1", [dep(1)]);
    const key = randomUUID();
    const move = () => service.mutate(actor, key, { kind: 'move', bookingId: b.id, targetDepartureId: dep(6) });
    const [first, second] = await Promise.all([move(), move()]);
    assert.deepEqual(first, second);
    await check(1, 8);
    await check(6, 8);
    assert.equal(await count('refunds WHERE amount_inr=800'), 1);
    const refundKey = randomUUID();
    const refund = () => service.mutate(actor, refundKey, { kind: 'refund', bookingId: first.id });
    await assert.rejects(refund(), /NOT_CANCELLED/);
    await db.query("UPDATE departures SET status='CANCELLED' WHERE id=$1", [dep(6)]);
    const r = await refund();
    assert.equal(r.status, 'REFUNDED');
    assert.deepEqual(await refund(), r);
    await check(6, 10);
    assert.equal(await count('refunds WHERE amount_inr=2900'), 1);
  });
  await t.test('Nest booking API enforces roles, replays, and keeps QR out of audit', async () => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const app = await NestFactory.create(
      {
        module: class TestModule {},
        controllers: [Api],
        providers: [
          { provide: Bookings, useValue: service },
          { provide: TicketService, useValue: tickets },
        ],
      },
      { logger: false, abortOnError: false },
    );
    try {
      await app.listen(0, '127.0.0.1');
      const url = await app.getUrl();
      const key = randomUUID();
      const send = (user: typeof admin | typeof actor, qty = 1) =>
        fetch(url + '/api/v1/bookings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
            Authorization:
              'Bearer ' + jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET!, { expiresIn: 60 }),
          },
          body: JSON.stringify({ seats: qty, departureId: dep(2) }),
        });
      assert.equal((await send(admin)).status, 403);
      const result = await send(actor);
      assert.equal(result.status, 201);
      assert.deepEqual(await result.json(), await (await send(actor)).json());
      assert.equal((await send(actor, 2)).status, 409);
      assert.equal(await count("audit_logs WHERE metadata::text LIKE '%qrPayload%'"), 0);
    } finally {
      await app.close();
    }
  });
});
