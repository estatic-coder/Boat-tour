import 'reflect-metadata';
import { startPayouts } from './payouts.js';
import { Bookings } from './bookings.js';
import { Seats } from './seats.js';
import { MockProvider } from './payment.js';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { z } from 'zod';
import { Api } from './api.js';
import { TicketService } from './checkin.js';
import { TicketCodec } from './ticket.js';

const config = z
  .object({
    JWT_SECRET: z.string().min(32),
    QR_HMAC_SECRET: z.string().min(32),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    GUIDE_PAYOUT_INR: z.coerce.number().int().positive().max(2147483647).optional(),
    PORT: z.coerce.number().int().positive().default(3002),
  })
  .parse(process.env);
const db = new Pool({ connectionString: config.DATABASE_URL });
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 });
redis.on('error', () => console.warn('Redis unavailable'));
db.on('error', () => console.warn('Postgres unavailable'));
@Module({
  controllers: [Api],
  providers: [
    {
      provide: Bookings,
      useValue: new Bookings(db, new Seats(redis), new TicketCodec(config.QR_HMAC_SECRET), new MockProvider()),
    },
    { provide: TicketService, useValue: new TicketService(db, redis, new TicketCodec(config.QR_HMAC_SECRET)) },
  ],
})
class BookingModule {
  private stopPayouts?: () => void;
  onApplicationBootstrap() {
    this.stopPayouts = startPayouts(db, config.GUIDE_PAYOUT_INR);
  }
  async onApplicationShutdown() {
    this.stopPayouts?.();
    redis.disconnect();
    await db.end();
  }
}
const app = await NestFactory.create(BookingModule, { logger: ['warn', 'error'] });
app.enableShutdownHooks();
await app.listen(config.PORT);
