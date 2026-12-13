import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, forecast } from './forecast.js';
import { risk, health, type Departure } from './risk.js';

const now = new Date('2026-12-12T01:00:00Z');
const d: Departure = {
  id: 'd',
  tourId: 't',
  lat: 10,
  lng: 76,
  category: 'BOAT',
  startsAt: new Date('2026-12-12T04:30:00Z'),
};
const clear = fixture(d, +now, 'CLEAR')[0];
test('boat outlook selects departure hour, caps score and includes thresholds', () => {
  const hours = fixture(d, +now);
  hours[3] = { ...hours[3], rainMmPerHr: 28, windKnots: 30, waveHeightM: 2 };
  const result = health(d, { source: 'FIXTURE', hours }, now);
  assert.equal(result.level, 'AT_RISK');
  assert.equal(result.score, 100);
  assert.equal(result.outlook48h.length, 48);
  assert.equal(result.outlook48h[0].riskScore, 10);
  assert.ok(result.factors.some((f) => f.label.includes('1.8 m')));
  assert.equal(risk('BOAT', { ...clear, waveHeightM: 1.8 }).hardBreach, true);
});
test('hike visibility, city heat, rain, wind and lightning', () => {
  assert.equal(risk('HIKE', { ...clear, visibilityKm: 3 }).level, 'WATCH');
  assert.equal(risk('HIKE', { ...clear, visibilityKm: 1.2 }).hardBreach, true);
  assert.equal(risk('CITY_WALK', { ...clear, temperatureC: 41 }).level, 'AT_RISK');
  for (const type of ['BOAT', 'HIKE', 'CITY_WALK'] as const) {
    assert.equal(risk(type, clear).level, 'GO');
    assert.equal(risk(type, { ...clear, thunderstorm: true }).hardBreach, true);
    assert.equal(risk(type, { ...clear, windKnots: 40 }).hardBreach, true);
    assert.equal(risk(type, { ...clear, rainMmPerHr: 40 }).hardBreach, true);
  }
});
test('missing marine or offline weather returns full deterministic fixture', async () => {
  const result = await forecast(d, now, async () => {
    throw new Error('offline');
  });
  assert.deepEqual(result, { hours: fixture(d, +now), source: 'FIXTURE' });
  const hours = Array.from({ length: 48 }, (_, i) => +now / 1000 + 3600 * i);
  const data = {
    time: hours,
    temperature_2m: hours.map(() => 25),
    precipitation: hours.map(() => 1),
    visibility: hours.map(() => 2000),
    wind_speed_10m: hours.map(() => 8),
    weather_code: hours.map(() => 95),
  };
  const noWaves = await forecast(d, now, async () => Response.json({ hourly: data }));
  assert.deepEqual(noWaves, result);
  const complete = await forecast(d, now, async () =>
    Response.json({ hourly: { ...data, wave_height: hours.map(() => 2) } }),
  );
  assert.equal(complete.hours[0].visibilityKm, 2);
  assert.equal(complete.hours[0].waveHeightM, 2);
  assert.equal(complete.hours[0].thunderstorm, true);
});

import { chainHash, verifyChain, type Entry } from './decisions.js';
import { readFileSync } from 'node:fs';
test('tagged receipt hash and tampered fixture', () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL('../../../packages/contracts/fixtures/decisions.receipt.' + name + '.json', import.meta.url),
        'utf8',
      ),
    ) as Entry & { canonicalRow: Entry };
  const ok = read('verified'),
    bad = read('tampered');
  assert.equal(chainHash(ok.prevHash, ok.canonicalRow), ok.hash);
  assert.notEqual(chainHash(bad.prevHash, bad.canonicalRow), bad.hash);
  let prev = 'GENESIS';
  const rows = Array.from({ length: 4 }, (_, i) => {
    const row = { ...ok.canonicalRow, decisionId: String(i), prevHash: prev };
    prev = chainHash(prev, row);
    return { ...row, hash: prev };
  });
  assert.equal(verifyChain(rows).valid, true);
  for (let i = 0; i < rows.length; i++) {
    const edited = structuredClone(rows);
    edited[i].confidence = 0;
    assert.equal(verifyChain(edited).brokenAtDecisionId, String(i));
  }
  assert.equal(verifyChain([rows[0], rows[2], rows[1], rows[3]]).valid, false);
});
import { grounded, permitted, toolArgs } from './agent.js';
test('policy needs all conditions and grounded results', () => {
  assert.ok(permitted(true, 0.9, 0.85, true));
  assert.ok(!permitted(true, 0.3, 0.85, true));
  assert.ok(!permitted(false, 1, 0.85, true));
  assert.ok(!permitted(true, 1, 0.85, false));
  const input = { action: 'CANCEL', confidence: 0.9, rationale: 'Wind 40 kt', toolCallRefs: [0, 1] };
  assert.throws(() => grounded(input, 'Wind 22 kt', 'CANCEL'));
  assert.throws(() => grounded(input, input.rationale, 'MONITOR'));
  assert.throws(() => toolArgs({ departureId: 'bad', extra: true }, 'id'));
});
import { checkIds, parseQuery, readOnly } from './concierge.js';
test('read-only tools reject writes and unreturned tours', () => {
  assert.throws(() => readOnly.parse({ tool: 'cancel_departure', input: {} }));
  assert.throws(() => checkIds(['fake'], [{ id: 'real' }]));
});
test('SIMULATION language filters', () => {
  assert.equal(parseQuery('നാളെ മലയാളം ബോട്ട്').category, 'BOAT');
  assert.equal(parseQuery('हिंदी में नाव').language, 'hi');
  assert.equal(parseQuery('randonnée en français demain').category, 'HIKE');
});
