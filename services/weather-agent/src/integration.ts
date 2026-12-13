import { randomUUID, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { DecisionApi, Decisions, verifyChain } from './decisions.js';
import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HealthApi, HealthService } from './health.js';
import { fixture, type Scenario } from './forecast.js';
import type { Health } from './risk.js';

test('SIMULATION seeded HTTP health, Redis TTL and outbox transitions', async () => {
  if (!process.env.TEST_DB_PORT || !process.env.TEST_REDIS_URL || !process.env.TEST_DB_PASSWORD)
    throw new Error('Use integration.sh');
  const db = new Pool({
    host: '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT),
    user: 'postgres',
    database: 'booking_test',
    password: process.env.TEST_DB_PASSWORD,
  });
  const redis = new Redis(process.env.TEST_REDIS_URL);
  const id = '44444444-4444-4444-8444-444444444402';
  let scenario: Scenario = 'CLEAR';
  let calls = 0;
  const service = new HealthService(db, redis, 300, async (d, now) => {
    calls++;
    const start = Math.floor(now.getTime() / 3600000) * 3600000;
    return { source: 'FIXTURE', hours: fixture(d, start, scenario) };
  });
  const app = await NestFactory.create(
    {
      module: class TestModule {},
      controllers: [HealthApi, DecisionApi],
      providers: [
        { provide: Decisions, useValue: new Decisions(db) },
        { provide: HealthService, useValue: service },
      ],
    },
    { logger: false, abortOnError: false },
  );
  try {
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    await app.listen(0, '127.0.0.1');
    const url = (await app.getUrl()) + '/api/v1/departures/' + id + '/health';
    async function read() {
      const res = await fetch(url);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-agent-mode'), 'SIMULATION');
      return (await res.json()) as Health;
    }
    assert.equal((await read()).level, 'GO');
    assert.ok((await redis.ttl('health:' + id)) > 0);
    const samples: number[] = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      const result = await read();
      samples.push(performance.now() - start);
      assert.equal(result.outlook48h.length, 48);
    }
    console.log(
      'SIMULATION warm GET /departures/:id/health, Node fetch, n=100, p95 ms',
      samples.sort((a, b) => a - b)[94].toFixed(2),
    );
    assert.equal(calls, 1);
    for (const next of ['RAIN', 'ROUGH_SEA', 'CLEAR'] as const) {
      scenario = next;
      await redis.del('health:' + id);
      const results = await Promise.all(Array.from({ length: 8 }, read));
      assert.ok(results.every((r) => r.level === (next === 'CLEAR' ? 'GO' : 'AT_RISK')));
    }
    const { rows } = await db.query(
      "SELECT payload FROM outbox_events WHERE topic='departure.health.changed' ORDER BY created_at",
    );
    assert.deepEqual(
      rows.map((r) => r.payload.payload.newLevel),
      ['AT_RISK', 'GO'],
    );
    assert.deepEqual(
      rows.map((r) => r.payload.payload.previousLevel),
      ['GO', 'AT_RISK'],
    );
    const decisions = new Decisions(db);
    const entries = await decisions.rows();
    assert.equal(entries.length, 5);
    assert.equal(verifyChain(entries).valid, true);
    const get = (path: string, role: string) =>
      fetch(url.split('/departures')[0] + '/decisions/' + path, {
        headers: {
          Authorization:
            'Bearer ' +
            jwt.sign(
              {
                sub: role === 'admin' ? '11111111-1111-4111-8111-111111111301' : '11111111-1111-4111-8111-111111111101',
                role,
              },
              process.env.JWT_SECRET!,
              { expiresIn: 60 },
            ),
        },
      });
    assert.equal((await get('verify-chain', 'tourist')).status, 403);
    assert.equal((await get('verify-chain', 'admin')).status, 200);
    assert.equal((await get(entries[0].decisionId + '/receipt', 'tourist')).status, 200);
    assert.equal((await get(entries[0].decisionId + '/receipt', 'guide')).status, 403);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        decisions.append(
          {
            decisionId: randomUUID(),
            departureId: id,
            agentMode: 'SIMULATION',
            confidence: 0.7,
            riskScore: 20,
            recommendedAction: 'PROCEED',
            rationale: 'SIMULATION fixture',
          },
          'scripted-simulation',
          { source: 'FIXTURE' },
          {},
          [],
        ),
      ),
    );
    assert.equal(verifyChain(await decisions.rows()).entriesChecked, 10);
    assert.ok(verifyChain(await decisions.rows()).valid);
    await db.query("UPDATE ai_decisions SET rationale='tampered' WHERE id=$1", [entries[2].decisionId]);
    assert.equal(verifyChain(await decisions.rows()).brokenAtDecisionId, entries[2].decisionId);
    assert.equal((await decisions.receipt(entries[0].decisionId, null)).chainValid, false);
    console.log('SIMULATION verified 5 seed hashes + 5 concurrent appends, identified edited row 3');
  } finally {
    await app.close();
    redis.disconnect();
    await db.end();
  }
});
