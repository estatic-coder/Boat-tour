import { Pool, type PoolClient } from 'pg';
import { Kafka, type Producer, type Consumer } from 'kafkajs';
import type { EventEnvelope } from '@excursions/shared-types';
import { StructuredLogger } from './logger.js';

export function createPgPool(): Pool {
  return new Pool({
    connectionString:
      process.env.DATABASE_URL ??
      'postgresql://excursions:change_me_postgres_dev@localhost:5432/excursions_db',
  });
}

export async function insertOutboxEvent(
  client: PoolClient,
  envelope: EventEnvelope,
): Promise<void> {
  await client.query(
    `INSERT INTO outbox_events (id, topic, aggregate_id, payload)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [envelope.eventId, envelope.eventType, envelope.aggregateId, JSON.stringify(envelope)],
  );
}

export class OutboxRelay {
  private producer: Producer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly pool: Pool,
    private readonly logger: StructuredLogger,
    private readonly clientId: string,
  ) {}

  async start(): Promise<void> {
    const brokers = (process.env.REDPANDA_BROKERS ?? 'localhost:19092')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const kafka = new Kafka({ clientId: this.clientId, brokers });
    this.producer = kafka.producer();
    try {
      await this.producer.connect();
      this.logger.info('Connected Redpanda outbox producer', { brokers });
    } catch (err) {
      this.logger.warn('Redpanda unavailable at startup; outbox relay will retry', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    this.timer = setInterval(() => void this.flushOnce(), 1000);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.producer) await this.producer.disconnect().catch(() => undefined);
  }

  async flushOnce(): Promise<void> {
    if (this.running || !this.producer) return;
    this.running = true;
    const client = await this.pool.connect().catch(() => null);
    if (!client) {
      this.running = false;
      return;
    }
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{
        id: string;
        topic: string;
        aggregate_id: string;
        payload: EventEnvelope;
      }>(
        `SELECT id, topic, aggregate_id, payload
         FROM outbox_events
         WHERE published_at IS NULL
         ORDER BY created_at ASC
         LIMIT 25
         FOR UPDATE SKIP LOCKED`,
      );
      for (const row of rows) {
        await this.producer.send({
          topic: row.topic,
          messages: [{ key: row.aggregate_id, value: JSON.stringify(row.payload) }],
        });
        await client.query(`UPDATE outbox_events SET published_at = NOW() WHERE id = $1`, [row.id]);
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      this.logger.warn('Outbox flush deferred', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      client.release();
      this.running = false;
    }
  }
}

export async function startIdempotentConsumer(params: {
  pool: Pool;
  logger: StructuredLogger;
  clientId: string;
  groupId: string;
  topics: string[];
  onEvent: (envelope: EventEnvelope, client: PoolClient) => Promise<void>;
}): Promise<Consumer | null> {
  const brokers = (process.env.REDPANDA_BROKERS ?? 'localhost:19092')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const kafka = new Kafka({ clientId: params.clientId, brokers });
  const consumer = kafka.consumer({ groupId: params.groupId });
  try {
    await consumer.connect();
    for (const topic of params.topics) {
      await consumer.subscribe({ topic, fromBeginning: false });
    }
    await consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        const envelope = JSON.parse(message.value.toString('utf8')) as EventEnvelope;
        const client = await params.pool.connect();
        try {
          await client.query('BEGIN');
          const { rowCount } = await client.query(
            `INSERT INTO processed_events (event_id, consumer_group)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [envelope.eventId, params.groupId],
          );
          if (rowCount && rowCount > 0) {
            await params.onEvent(envelope, client);
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          params.logger.error('Consumer failed processing event', {
            eventId: envelope.eventId,
            error: err instanceof Error ? err.message : String(err),
          });
        } finally {
          client.release();
        }
      },
    });
    return consumer;
  } catch (err) {
    params.logger.warn('Redpanda consumer offline at startup', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
