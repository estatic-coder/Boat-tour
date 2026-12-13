import type { IncomingMessage } from 'node:http';
import { Channels } from './channels.js';
import 'reflect-metadata';
import { Controller, Get, Headers, Param, Patch, HttpCode, HttpException, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { Kafka, logLevel, Partitioners } from 'kafkajs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { deliver, event, flush } from './events.js';
const env = z
  .object({
    DATABASE_URL: z.string(),
    REDIS_URL: z.string(),
    REDPANDA_BROKERS: z.string(),
    JWT_SECRET: z.string().min(32),
  })
  .parse(process.env);
const db = new Pool({ connectionString: env.DATABASE_URL });
const cache = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
const kafka = new Kafka({
  clientId: 'notifications-v2',
  brokers: env.REDPANDA_BROKERS.split(','),
  logLevel: logLevel.NOTHING,
});
const producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner });
const consumer = kafka.consumer({ groupId: 'split-notifications-v2' });
const channels = new Channels();
const topic = 'excursions.v2';
// OpenCode's relay can claim a shared row and publish using its event type as the topic.
const topics = [
  topic,
  'seat.booked',
  'booking.confirmed',
  'booking.cancelled',
  'departure.cancelled',
  'tour.status.changed',
  'guide.arrived',
  'pickup.location.updated',
  'ticket.checked_in',
  'alert.missing_guide',
  'weather.decision.recorded',
  'departure.health.changed',
  'waitlist.offer.created',
  'waitlist.offer.accepted',
  'guide.replacement.recommended',
  'guide.replacement.approved',
  'checkin.synced',
];
let ready = false,
  stopped = false;
async function start() {
  try {
    const admin = kafka.admin();
    await admin.connect();
    try {
      await admin.createTopics({
        topics: topics.map((topic) => ({ topic, numPartitions: 1, replicationFactor: 1 })),
        waitForLeaders: true,
      });
    } finally {
      await admin.disconnect();
    }
    await producer.connect();
    await consumer.connect();
    await consumer.subscribe({ topics, fromBeginning: true });
    await consumer.run({
      eachMessage: async ({ message }) => {
        let raw;
        try {
          raw = JSON.parse(message.value?.toString() ?? 'null');
        } catch {
          return;
        }
        const parsed = event.safeParse(
          raw?.producer === 'legacy-sync' && raw.eventType === 'seat.booked'
            ? {
                id: raw.eventId,
                type: raw.eventType,
                key: raw.aggregateId,
                version: 1,
                occurredAt: raw.occurredAt,
                payload: raw.payload,
              }
            : raw,
        );
        if (parsed.success) {
          console.info(
            JSON.stringify({
              service: 'notifications',
              eventId: parsed.data.id,
              correlationId:
                message.headers?.correlationId?.toString() ??
                (await cache.get('correlation:' + parsed.data.id)) ??
                parsed.data.id,
            }),
          );
          await deliver(db, cache, parsed.data);
        }
      },
    });
    ready = true;
    void drain();
    while (!stopped) {
      try {
        await flush(db, async (e) => {
          await producer.send({
            topic,
            messages: [
              {
                key: e.key,
                value: JSON.stringify(e),
                headers: { correlationId: (await cache.get('correlation:' + e.id).catch(() => null)) ?? e.id },
              },
            ],
          });
        });
      } catch {
        console.warn('SIMULATION outbox retry pending');
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  } catch {
    if (!stopped) setTimeout(start, 2000);
  }
}
async function drain() {
  while (!stopped) {
    try {
      await channels.drain(db);
    } catch {
      console.warn('Notification delivery pending');
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
function actor(header: string) {
  try {
    return z
      .object({ sub: z.string().uuid(), role: z.enum(['tourist', 'guide', 'admin']), exp: z.number() })
      .parse(jwt.verify(header.slice(7), env.JWT_SECRET, { algorithms: ['HS256'] }));
  } catch {
    throw new HttpException({ error: { code: 'UNAUTHORIZED', message: 'Login required' } }, 401);
  }
}
const fields =
  'id,user_id AS "userId",booking_id AS "bookingId",channel,title,body,is_read AS "read",created_at AS "createdAt"';
@Controller()
class Api {
  @Get('health') health() {
    return { status: 'ok', brokerReady: ready, mode: 'SIMULATION' };
  }
  @Get('api/v1/notifications') async list(@Headers('authorization') auth: string) {
    const a = actor(auth);
    return (
      await db.query(
        `SELECT ${fields} FROM notifications WHERE $1 OR (user_id=$2 AND channel='IN_APP') ORDER BY created_at DESC LIMIT 200`,
        [a.role === 'admin', a.sub],
      )
    ).rows;
  }
  @Patch('api/v1/notifications/:id/read') @HttpCode(200) async mark(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
  ) {
    const a = actor(auth);
    const row =
      z.string().uuid().safeParse(id).success &&
      (
        await db.query(`UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2 RETURNING ${fields}`, [
          id,
          a.sub,
        ])
      ).rows[0];
    if (!row) throw new HttpException({ error: { code: 'NOT_FOUND', message: 'No notification' } }, 404);
    return row;
  }
}
@Module({ controllers: [Api] })
class App {
  async onApplicationShutdown() {
    stopped = true;
    await consumer.disconnect();
    await producer.disconnect();
    cache.disconnect();
    await channels.close();
    await db.end();
  }
}
const app = await NestFactory.create(App, { logger: ['error', 'warn'] });
app.use((req: IncomingMessage, _res: unknown, next: () => void) => {
  const correlationId = z.string().uuid().safeParse(req.headers['x-correlation-id']).data;
  if (correlationId)
    console.info(JSON.stringify({ service: 'notification-service', correlationId, method: req.method }));
  next();
});
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT ?? 3004));
console.info('SIMULATION notification service');
void start();
