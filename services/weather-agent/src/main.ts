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
@Module({
  controllers: [HealthApi, DecisionApi],
  providers: [
    { provide: Decisions, useValue: new Decisions(db) },
    { provide: HealthService, useValue: new HealthService(db, cache, env.HEALTH_TTL_SECONDS) },
  ],
})
class WeatherModule {
  async onApplicationShutdown() {
    cache.disconnect();
    await db.end();
  }
}
const app = await NestFactory.create(WeatherModule, { logger: ['error', 'warn'] });
app.enableShutdownHooks();
await app.listen(env.PORT);
console.info(JSON.stringify({ mode: 'SIMULATION', service: 'weather-agent', feature: 'departure.health' }));
