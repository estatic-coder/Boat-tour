import { AsyncLocalStorage } from 'node:async_hooks';
import type { Redis } from 'ioredis';
import type { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
const requests = new AsyncLocalStorage<{ cache: Redis; correlationId: string }>();
export function trace(cache: Redis, service: string) {
  return (req: IncomingMessage, _res: unknown, next: () => void) => {
    const correlationId = z.string().uuid().safeParse(req.headers['x-correlation-id']).data ?? randomUUID();
    req.headers['x-correlation-id'] = correlationId;
    if (req.url?.startsWith('/api/v1/')) console.info(JSON.stringify({ service, correlationId, method: req.method }));
    requests.run({ cache, correlationId }, next);
  };
}
// The tagged event envelope has no metadata field. Keep trace context
// separately until the relay has written it into Kafka headers.
export async function correlate(eventId: string) {
  const ctx = requests.getStore();
  if (ctx) await ctx.cache.set('correlation:' + eventId, ctx.correlationId, 'EX', 86400).catch(() => undefined);
}
