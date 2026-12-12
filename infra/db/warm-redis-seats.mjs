#!/usr/bin/env node
/**
 * Redis seat warm-up: rebuild seats:{departureId} (and the running code's
 * seats:dep:{departureId}) from Postgres departures.seats_remaining.
 * Postgres is durable truth; Redis is the atomic hot counter.
 *
 * Usage: node infra/db/warm-redis-seats.mjs
 * Env: DATABASE_URL (default local), REDIS_URL (default redis://localhost:6379)
 * Drivers (pg, ioredis) are resolved from the workspace (services/catalog-booking)
 * so this script needs no separate install.
 *
 * The pure mapping below is unit-checkable without live stores:
 *   node -e "import('./infra/db/warm-redis-seats.mjs').then(m=>console.log(m.buildSeatAssignments([{id:'d1',seats_remaining:7}])))"
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function buildSeatAssignments(rows) {
  const assignments = [];
  for (const row of rows) {
    const remaining = Number(row.seats_remaining);
    if (!Number.isFinite(remaining) || remaining < 0) continue;
    assignments.push({ key: `seats:${row.id}`, value: String(remaining) });
    assignments.push({ key: `seats:dep:${row.id}`, value: String(remaining) });
  }
  return assignments;
}

function loadDriver(name, repoRoot) {
  const candidates = [
    join(repoRoot, 'services/catalog-booking/package.json'),
    join(repoRoot, 'services/legacy-sync/package.json'),
    join(repoRoot, 'package.json'),
  ];
  for (const anchor of candidates) {
    try {
      const req = createRequire(join(dirname(anchor), 'noop.js'));
      return req(name);
    } catch {
      /* try next anchor */
    }
  }
  throw new Error(`Cannot resolve driver "${name}" from workspace; run pnpm install first.`);
}

async function main() {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pg = loadDriver('pg', repoRoot);
  const { Redis } = loadDriver('ioredis', repoRoot);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://excursions:change_me_postgres_dev@localhost:5432/excursions_db' });
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 1 });
  try {
    const { rows } = await pool.query('SELECT id, seats_remaining FROM departures WHERE status <> $1', ['CANCELLED']);
    const assignments = buildSeatAssignments(rows);
    const started = Date.now();
    for (const a of assignments) await redis.set(a.key, a.value);
    console.log(`warm-redis-seats: wrote ${assignments.length} keys for ${rows.length} departures in ${Date.now() - started}ms`);
  } finally {
    await redis.quit().catch(() => undefined);
    await pool.end().catch(() => undefined);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error(`warm-redis-seats FAILED: ${err.message}`);
    console.error('Expected: Postgres + Redis reachable (docker compose up). Not verified in this environment.');
    process.exit(1);
  });
}
