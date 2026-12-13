import type { IncomingMessage } from 'node:http';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Controller, Get, Module, Query, Param, HttpException } from '@nestjs/common';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { MongoClient } from 'mongodb';
import { z } from 'zod';
import { Catalog } from './catalog.js';
const env = z
  .object({
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    MONGO_URL: z.string(),
    TOUR_CACHE_TTL: z.coerce.number().int().positive().default(60),
  })
  .parse(process.env);
const db = new Pool({ connectionString: env.DATABASE_URL });
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
const mongo = new MongoClient(env.MONGO_URL, { serverSelectionTimeoutMS: 1200 });
const catalog = new Catalog(db, redis, mongo.db(), env.TOUR_CACHE_TTL);
async function read<T>(job: () => Promise<T>) {
  try {
    const v = await job();
    if (!v) throw new HttpException({ error: { code: 'NOT_FOUND', message: 'No matching record' } }, 404);
    return v;
  } catch (e) {
    if (e instanceof HttpException) throw e;
    if (e instanceof z.ZodError)
      throw new HttpException({ error: { code: 'INVALID_QUERY', message: 'Check filters or identifier' } }, 400);
    throw new HttpException({ error: { code: 'UNAVAILABLE', message: 'Catalog unavailable' } }, 503);
  }
}
@Controller()
class Tours {
  @Get('health') ready() {
    return { status: 'ok' };
  }
  @Get('api/v1/tours') search(@Query() q: unknown) {
    return read(() => catalog.search(q));
  }
  @Get('api/v1/tours/:id') one(@Param('id') id: string) {
    return read(async () => (await catalog.load(undefined, z.string().uuid().parse(id)))[0]);
  }
  @Get('api/v1/departures') departures(@Query() q: unknown) {
    return read(async () => (await catalog.search(q, true)).flatMap((t) => t.departures));
  }
  @Get('api/v1/departures/:id') departure(@Param('id') id: string) {
    return read(async () => (await catalog.load(undefined, undefined, z.string().uuid().parse(id)))[0]?.departures[0]);
  }
}
@Module({ controllers: [Tours] })
class App {
  async onApplicationShutdown() {
    redis.disconnect();
    await Promise.all([db.end(), mongo.close()]);
  }
}
const app = await NestFactory.create(App, { logger: ['warn', 'error'] });
app.use((req: IncomingMessage, _res: unknown, next: () => void) => {
  const correlationId = z.string().uuid().safeParse(req.headers['x-correlation-id']).data;
  if (correlationId) console.info(JSON.stringify({ service: 'tour-service', correlationId, method: req.method }));
  next();
});
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT ?? 3001));
