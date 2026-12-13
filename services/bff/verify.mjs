import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.API_BASE;
async function call(path, token, body, expected = 200, key = randomUUID()) {
  const r = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(r.status, expected, path + ' returned ' + r.status);
  return r.json();
}
const login = async (role) =>
  (await call('/auth/login', null, { email: role + '@demo.test', password: process.env.DEMO_PASSWORD })).accessToken;
test('SIMULATION through isolated BFF', async () => {
  const tourist = await login('tourist'),
    admin = await login('admin'),
    guide = await login('guide');
  await call('/admin/alerts', tourist, undefined, 403);
  await call('/guide/departures', tourist, undefined, 403);
  await call('/stream', null, undefined, 401);
  await call('/tours?date=invalid', null, undefined, 400);
  const tomorrow = new Date(Date.now() + 86400000 + 19800000).toISOString().slice(0, 10);
  const query = '/tours?date=' + tomorrow + '&category=BOAT';
  const [tour] = await call(query);
  const dep = tour.departures[0].id;
  for (const path of [query, '/departures/' + dep + '/health']) {
    await call(path);
    const ms = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      await call(path);
      ms.push(performance.now() - start);
    }
    console.log('Node fetch n=100', path, 'p95 ms', ms.sort((a, b) => a - b)[94].toFixed(2));
  }
  const b = await call('/bookings', tourist, { departureId: dep, seats: 1 }, 201);
  assert.equal(b.status, 'CONFIRMED');
  const updated = (await call(query))[0].departures[0];
  assert.equal(updated.seatsRemaining, tour.departures[0].seatsRemaining - 1);
  await call('/tickets/verify', tourist, { qrPayload: b.ticket.qrPayload }, 403);
  await call('/stream?departureId=' + dep, guide, undefined, 403);
  assert.equal((await call('/decisions/verify-chain', admin)).valid, true);
  const ask = await call('/concierge/query', tourist, { query: 'bateau demain under 3000' });
  assert.equal(ask.agentMode, 'SIMULATION');
  assert.ok(ask.recommendedTours.some((t) => t.id === tour.id));
  const prefs = { fallback: 'REFUND' };
  await call('/bookings/' + b.id + '/weather-guard', tourist, prefs);
  const stream = await fetch(base + '/stream?departureId=' + dep, {
    headers: { Authorization: 'Bearer ' + tourist },
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(stream.status, 200);
  const reader = stream.body.getReader();
  const decision = await call('/demo/inject-weather', admin, { departureId: dep, scenario: 'ROUGH_SEA' });
  assert.equal(decision.agentMode, 'SIMULATION');
  assert.equal(decision.decisionAction, 'EXECUTED');
  const receipt = await call('/decisions/' + decision.decisionId + '/receipt', tourist);
  assert.equal(receipt.chainValid, true);
  let received = '';
  while (!received.includes('departure.cancelled')) {
    const part = await reader.read();
    if (part.done) throw Error('SSE closed early');
    received += new TextDecoder().decode(part.value);
  }
  await reader.cancel();
  const events = received
    .split('\n')
    .filter((s) => s.startsWith('data: '))
    .map((s) => JSON.parse(s.slice(6)));
  assert.deepEqual(events.find((e) => e.type === 'departure.cancelled').payload.affectedBookingIds, [b.id]);
  const path = '/bookings/' + b.id + '/refund';
  await call(path, tourist, {}, 400);
  assert.equal((await call('/bookings/' + b.id, tourist)).status, 'CONFIRMED');
  const notices = await call('/notifications', tourist);
  assert.ok(
    notices.some(
      (n) => n.bookingId === b.id && n.body.includes('REFUND') && n.body.includes('/bookings/' + b.id + '/reschedule'),
    ),
  );
  assert.equal((await call(path, tourist, { confirm: true })).status, 'REFUNDED');
  console.log('SIMULATION cancellation → Redpanda → SSE and refund preview → confirmed refund');
  const hike = (await call('/tours?date=' + tomorrow + '&category=HIKE'))[0].departures[0].id;
  const recommended = await call('/demo/inject-weather', admin, { departureId: hike, scenario: 'HIGH_WIND' });
  assert.equal(recommended.decisionAction, 'RECOMMENDED');
  assert.equal(
    (
      await call('/admin/weather/decisions/' + recommended.decisionId + '/override', admin, {
        action: 'KEEP_DEPARTURE',
        reason: 'Manual review',
      })
    ).decisionAction,
    'OVERRIDDEN',
  );
  assert.equal((await call('/decisions/verify-chain', admin)).valid, true);
  const booked = await call('/bookings', tourist, { departureId: hike, seats: 1 }, 201);
  const qr = JSON.parse(Buffer.from(booked.ticket.qrPayload, 'base64url').toString());
  assert.equal(qr.v, 2);
  const bundle = await call('/guide/offline-bundle?departureId=' + hike, admin);
  assert.equal(bundle.keyId, qr.kid);
  assert.ok(bundle.manifest[0].tickets.some((t) => t.ticketId === qr.t));
  const entry = {
    ticketId: qr.t,
    departureId: qr.d,
    kid: qr.kid,
    signature: qr.s,
    checkedInAt: new Date().toISOString(),
  };
  const batch = await call('/guide/checkins/sync', admin, {
    deviceId: 'device-1',
    entries: [{ ...entry, signature: 'bad' }, entry, entry],
  });
  assert.deepEqual(
    batch.results.map((r) => r.outcome),
    ['INVALID_SIGNATURE', 'ACCEPTED', 'DUPLICATE'],
  );
  assert.equal(
    (await call('/guide/checkins/sync', admin, { deviceId: 'device-1', entries: [entry] })).results[0].outcome,
    'DUPLICATE',
  );
  console.log('Ed25519 bundle and mixed batch replay passed');
  const link = '/bookings/' + booked.id + '/share-link';
  const initial = await call(link, tourist, {}, 201);
  const fresh = await call(link, tourist, {}, 201);
  await call('/share/' + initial.shareToken, null, undefined, 410);
  const shared = await call('/share/' + fresh.shareToken);
  for (const forbidden of [booked.id, booked.userId, 'email', 'guestName', 'guideName', 'bookingId'])
    assert.ok(!JSON.stringify(shared).includes(forbidden));
  assert.equal(shared.departureId, hike);
  assert.match(process.env.COMPOSE_PROJECT_NAME, /^kerala-check-[0-9a-f]{8}$/);
  execFileSync('docker', [
    'compose',
    'exec',
    '-T',
    'db',
    'psql',
    '-U',
    'postgres',
    '-d',
    'kerala',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    "UPDATE share_links SET expires_at=now()-interval '1 minute' WHERE revoked_at IS NULL",
  ]);
  await call('/share/' + fresh.shareToken, null, undefined, 410);
  console.log('Pickup link expiry, rotation and privacy passed');
  const alerts = await call('/demo/trigger-missing-guide', admin, {});
  const missing = alerts.find((a) => a.departureId.endsWith('4404'));
  assert.ok(missing);
  const route = '/admin/departures/' + missing.departureId + '/guide-replacements';
  const options = await call(route, admin);
  assert.ok(options.length > 0 && options.every((o) => o.languages.includes('fr')));
  const approval = route + '/' + options[0].recommendationId + '/approve';
  await call(approval, tourist, {}, 403);
  const approved = await call(approval, admin, {});
  assert.equal(approved.status, 'APPROVED');
  assert.equal((await call(approval, admin, {})).guideId, approved.guideId);
  console.log('Language filtering and repeated guide approval passed');
  for (let i = 0; i < 11; i++) await call('/concierge/query', tourist, { query: 'boat' });
  await call('/concierge/query', tourist, { query: 'boat' }, 429);
  const reset = await call('/demo/reset', admin, {});
  assert.ok(reset.reset && reset.seededCounts.departures > 0);
  console.log('Rate limiting and isolated seed reset passed');
  await call('/demo/story-step', tourist, {}, 403);
  assert.equal((await call('/demo/story-step', admin, {})).started, true);
  assert.ok(Array.isArray(await call('/demo/story-step', admin, {})));
  const story = await call('/demo/story-step', admin, {});
  assert.equal(story.decisionAction, 'EXECUTED');
  assert.equal((await call('/demo/story-step', admin, {})).finished, true);
  await call('/demo/reset', admin, {});
  console.log('Admin story GPS, alert, SIMULATION cancellation and reset passed');
});
