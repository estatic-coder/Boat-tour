import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { TicketCodec } from './ticket.js';
import { Seats, withReservation, CommitUnknown } from './seats.js';
import { MockProvider } from './payment.js';

const codec = new TicketCodec(randomBytes(32).toString('hex'));
const dep = randomUUID();
const end = Date.UTC(2030, 0, 1);
const token = codec.issue(dep, new Date(end));
const raw = codec.encode(token);

test('signed pass contains only the five QR fields', () => {
  assert.deepEqual(Object.keys(JSON.parse(Buffer.from(raw, 'base64url').toString())), [
    'ticketId',
    'departureId',
    'exp',
    'nonce',
    'sig',
  ]);
  assert.deepEqual(codec.verify(raw, dep, end - 1), token);
});
test('rejects tampering and noncanonical encodings', () => {
  for (const edit of [
    { ticketId: randomUUID() },
    { nonce: randomUUID() },
    { departureId: randomUUID() },
    { exp: token.exp + 1 },
    { sig: 'a'.repeat(43) },
    { email: 'extra' },
  ]) {
    assert.equal(
      codec.verify(Buffer.from(JSON.stringify({ ...token, ...edit })).toString('base64url'), dep, end - 1),
      'INVALID',
    );
  }
  assert.equal(codec.verify(raw + '!', dep, end - 1), 'INVALID');
});
test('expires at the exact cutoff', () => assert.equal(codec.verify(raw, dep, end), 'EXPIRED'));
test('wrong departure', () => assert.equal(codec.verify(raw, randomUUID(), end - 1), 'WRONG_DEPARTURE'));

test('mock capture and refund references are stable and distinct', () => {
  const provider = new MockProvider();
  const key = randomUUID();
  const ref = provider.capture(key, 100, 'MOCK_UPI');
  assert.equal(ref, provider.capture(key, 100, 'MOCK_UPI'));
  assert.notEqual(ref, provider.refund(key, 100));
  assert.equal(provider.refund(key, 100), provider.refund(key, 100));
});

const url = process.env.TEST_REDIS_URL;
test('Compose Redis reservations', { skip: !url }, async (t) => {
  const redis = new Redis(url!, { maxRetriesPerRequest: 1, retryStrategy: () => null });
  const seats = new Seats(redis);
  const a = randomUUID(),
    b = randomUUID();
  t.after(async () => {
    try {
      await redis.del('seats:' + a, 'seats:' + b);
    } finally {
      redis.disconnect();
    }
  });
  const count = (id: string) => redis.get('seats:' + id).then(Number);
  await t.test('50 simultaneous requests for the last 7 seats', async () => {
    const results = await Promise.all(Array.from({ length: 50 }, () => seats.reserve(a, 1, 7)));
    assert.equal(results.filter((n) => n === -1).length, 43);
    assert.deepEqual(results.filter((n) => n >= 0).sort(), [0, 1, 2, 3, 4, 5, 6]);
    assert.equal(await count(a), 0);
  });
  await t.test('multi-seat denial leaves counter unchanged', async () => {
    assert.equal(await seats.reserve(b, 3, 2), -1);
    assert.equal(await count(b), 2);
  });
  await t.test('injected payment failure compensates the reservation and reports failure', async () => {
    const provider = new MockProvider(() => true);
    const failures: unknown[] = [];
    await assert.rejects(
      withReservation(
        seats,
        { id: b, qty: 2, remaining: 2 },
        async () => provider.capture(randomUUID(), 100, 'MOCK_CARD'),
        async (error) => {
          failures.push(error);
        },
      ),
      /PAYMENT_FAILED/,
    );
    assert.equal(failures.length, 1);
    assert.equal(await count(b), 2);
  });
  await t.test('move releases old seats only after successful commit callback', async () => {
    const before = (await count(a)) + (await count(b));
    await withReservation(
      seats,
      { id: b, qty: 2, remaining: 2 },
      async () => {
        assert.equal(await count(a), 0);
        assert.equal(await count(b), 0);
      },
      async () => assert.fail(),
      a,
    );
    assert.equal(await count(a), 2);
    assert.equal((await count(a)) + (await count(b)), before);
  });
  await t.test('uncertain commit invalidates both counters', async () => {
    await assert.rejects(
      withReservation(
        seats,
        { id: a, qty: 1, remaining: 2 },
        async () => {
          throw new CommitUnknown();
        },
        async () => {},
        b,
      ),
      CommitUnknown,
    );
    assert.deepEqual(await redis.mget('seats:' + a, 'seats:' + b), [null, null]);
  });
});

import { outcome } from './checkin.js';
test('stored ticket replay, revocation and cancelled departure', () => {
  const pass = {
    ...token,
    bookingId: randomUUID(),
    seats: 2,
    guideId: randomUUID(),
    assignedUser: randomUUID(),
    cancelled: false,
    status: 'ACTIVE' as const,
  };
  assert.equal(outcome(pass, dep, end - 1), 'VALID');
  assert.equal(outcome({ ...pass, status: 'USED' }, dep, end - 1), 'ALREADY_CHECKED_IN');
  assert.equal(outcome({ ...pass, status: 'REVOKED' }, dep, end - 1), 'INVALID');
  assert.equal(outcome({ ...pass, cancelled: true }, dep, end - 1), 'CANCELLED_DEPARTURE');
});

import jwt from 'jsonwebtoken';
import { authenticate, publicResult } from './api.js';
test('v2 outcome names', () => {
  assert.equal(publicResult({ outcome: 'ALREADY_CHECKED_IN' }).outcome, 'ALREADY_USED');
  assert.equal(publicResult({ outcome: 'INVALID' }).outcome, 'INVALID_SIGNATURE');
});
test('ticket routes require signed guide or admin claims', () => {
  const secret = randomBytes(32).toString('hex');
  const sub = randomUUID();
  const header = (role: string) => 'Bearer ' + jwt.sign({ role, sub }, secret, { expiresIn: 60 });
  for (const role of ['guide', 'admin']) assert.deepEqual(authenticate(header(role), secret), { id: sub, role });
  assert.throws(() => authenticate(header('tourist'), secret), { status: 403 });
  assert.throws(() => authenticate(undefined, secret), { status: 401 });
});
import { once, type Receipt } from './replay.js';
test('payment retries return the original receipt and reject a changed body or actor', async () => {
  const records = new Map<string, Receipt<string>>();
  const store = {
    lock: async (key: string) => records.get(key),
    store: async (key: string, value: Receipt<string>) => {
      records.set(key, value);
    },
  };
  const user = randomUUID(),
    key = randomUUID();
  const provider = new MockProvider();
  let captures = 0;
  const capture = async (k: string) => {
    captures++;
    return provider.capture(k, 100, 'MOCK_CARD');
  };
  const create = (actor: string, seats: number) =>
    once(store, key, actor, 'create', { departureId: dep, seats }, capture);
  const first = await create(user, 1);
  assert.equal(await once(store, key, user, 'create', { seats: 1, departureId: dep }, capture), first);
  await assert.rejects(create(user, 2), /IDEMPOTENCY_CONFLICT/);
  await assert.rejects(create(randomUUID(), 1), /IDEMPOTENCY_CONFLICT/);
  assert.equal(captures, 1);
});
import { generateKeyPairSync } from 'node:crypto';
test('Ed25519 compact claims, tamper, expiry, departure and key overlap', () => {
  const key = () => generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  const secret = randomBytes(32).toString('hex');
  const first = new TicketCodec(secret, key());
  const encoded = first.encode(first.issue(dep, new Date(end)));
  const value = JSON.parse(Buffer.from(encoded, 'base64url').toString());
  assert.deepEqual(Object.keys(value), ['v', 't', 'd', 'exp', 'n', 'kid', 's']);
  const next = key();
  const overlap = new TicketCodec(secret, next, [first.publicKey().publicKeyPem]);
  assert.equal(typeof overlap.verify(encoded, dep, end - 1), 'object');
  assert.equal(overlap.verify(encoded, dep, end), 'EXPIRED');
  assert.equal(overlap.verify(encoded, randomUUID(), end - 1), 'WRONG_DEPARTURE');
  assert.equal(new TicketCodec(secret, next).verify(encoded, dep, end - 1), 'INVALID');
  value.exp += 3600;
  assert.equal(overlap.verify(Buffer.from(JSON.stringify(value)).toString('base64url'), dep, end - 1), 'INVALID');
});
