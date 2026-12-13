import { trace } from './trace.js';
import { Concierge } from './concierge.js';
import { Agent, WeatherApi } from './agent.js';
import { DecisionApi, Decisions } from './decisions.js';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { z } from 'zod';
import { HealthApi, HealthService } from './health.js';
const env = z
  .object({
    JWT_SECRET: z.string().min(32),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    HEALTH_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    PORT: z.coerce.number().int().positive().default(3003),
  })
  .parse(process.env);
const db = new Pool({ connectionString: env.DATABASE_URL });
const cache = new Redis(env.REDIS_URL, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
cache.on('error', () => console.warn('SIMULATION weather cache unavailable'));
db.on('error', () => console.warn('SIMULATION database unavailable'));
const chain = new Decisions(db);
const agent = new Agent(db, cache, chain);
@Module({
  controllers: [Concierge, HealthApi, DecisionApi, WeatherApi],
  providers: [
    { provide: Agent, useValue: agent },
    { provide: Decisions, useValue: chain },
    { provide: HealthService, useValue: new HealthService(db, cache, env.HEALTH_TTL_SECONDS) },
  ],
})
class WeatherModule {
  private timer?: NodeJS.Timeout;
  onApplicationBootstrap() {
    this.timer = setInterval(() => void agent.scan().catch(() => console.warn('Scan deferred')), 300000);
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    cache.disconnect();
    await db.end();
  }
}
const app = await NestFactory.create(WeatherModule, { logger: ['error', 'warn'] });
app.use(trace(cache, 'weather-agent'));
app.enableShutdownHooks();
await app.listen(env.PORT);
console.info(JSON.stringify({ mode: 'SIMULATION', service: 'weather-agent', feature: 'departure.health' }));
