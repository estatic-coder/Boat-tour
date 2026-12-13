import { correlate } from './trace.js';
import { randomUUID } from 'node:crypto';
import { Controller, Get, Param, Res, HttpException } from '@nestjs/common';
import type { ServerResponse as Response } from 'node:http';
import type { Pool } from 'pg';
import type { Redis } from 'ioredis';
import { forecast, type Scenario } from './forecast.js';
import { health, type Health, type Departure } from './risk.js';

// OpenCode migrations 001-003 store the pickup on tours and the routing
// key inside the outbox envelope.
export const lookup = `SELECT d.id,d.tour_id AS "tourId",d.starts_at AS "startsAt",t.category,t.pickup_lat AS lat,t.pickup_lng AS lng FROM departures d JOIN tours t ON t.id=d.tour_id WHERE d.id=$1`;
export class HealthService {
  private pending = new Map<string, Promise<Health>>();
  constructor(
    private db: Pool,
    private redis: Redis,
    private ttl: number,
    private provider = forecast,
  ) {}
  async get(id: string) {
    const cached = await this.redis.get('health:' + id).catch(() => null);
    if (cached) return JSON.parse(cached) as Health;
    const active = this.pending.get(id);
    if (active) return active;
    const task = this.refresh(id).finally(() => this.pending.delete(id));
    this.pending.set(id, task);
    return task;
  }
  private async refresh(id: string) {
    const {
      rows: [d],
    } = await this.db.query<Departure>(lookup, [id]);
    if (!d) throw new HttpException({ error: { code: 'NOT_FOUND', message: 'Departure unavailable' } }, 404);
    const now = new Date();
    const scenario = process.env.DEMO_MODE === 'true' ? await this.redis.get('scenario:' + id) : null;
    const result = health(d, await this.provider(d, now, fetch, (scenario as Scenario) ?? undefined), now);
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['weather:' + id]);
      const type = 'departure.health.changed';
      const {
        rows: [latest],
      } = await client.query<{ level: string }>(
        `SELECT payload->'payload'->>'newLevel' AS level FROM outbox_events WHERE topic=$1 AND aggregate_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,
        [type, id],
      );
      const previousLevel = latest?.level ?? (await this.redis.get('health-level:' + id).catch(() => null));
      // On first observation there is no transition. The last change in
      // Postgres takes precedence if Redis was evicted or a publish retried.
      if (previousLevel && previousLevel !== result.level) {
        const payload = {
          departureId: id,
          previousLevel,
          newLevel: result.level,
          score: result.score,
          source: result.source,
        };
        const event = { id: randomUUID(), type, version: 1, key: id, occurredAt: now.toISOString(), payload };
        await correlate(event.id);
        await client.query(
          `INSERT INTO outbox_events(id,topic,aggregate_id,payload,created_at) VALUES($1,$2,$3,$4,clock_timestamp())`,
          [event.id, type, id, event],
        );
      }
      await client.query('COMMIT');
      await this.redis
        .multi()
        .set('health-level:' + id, result.level)
        .set('health:' + id, JSON.stringify(result), 'EX', this.ttl)
        .exec()
        .catch(() => console.warn('SIMULATION health cache unavailable'));
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

@Controller()
export class HealthApi {
  constructor(private service: HealthService) {}
  @Get('health') ready() {
    return { status: 'ok', mode: 'SIMULATION' };
  }
  @Get('api/v1/departures/:departureId/health')
  async read(@Param('departureId') id: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('X-Agent-Mode', 'SIMULATION');
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
      throw new HttpException({ error: { code: 'INVALID_REQUEST', message: 'Expected a departure UUID' } }, 400);
    try {
      return await this.service.get(id.toLowerCase());
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Forecast unavailable' } }, 503);
    }
  }
}
