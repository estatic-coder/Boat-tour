import { trace } from './trace.js';
import { Recovery } from './recovery.js';
import 'reflect-metadata';
import { All, Controller, Module, Req, Res, HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { register, collectDefaultMetrics, Histogram } from 'prom-client';
import { Operations } from './operations.js';
import { authenticate, authorize, fail, server, uuid } from './policy.js';
const env = z
  .object({
    JWT_SECRET: z.string().min(32),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    TOUR_URL: z.string().url(),
    BOOKING_URL: z.string().url(),
    WEATHER_URL: z.string().url(),
    NOTIFICATION_URL: z.string().url(),
    RATE_LIMIT: z.coerce.number().positive().default(240),
  })
  .parse(process.env);
const demo = process.env.DEMO_MODE === 'true';
const spec = readFileSync(process.env.OPENAPI_PATH ?? '../../packages/contracts/openapi.yaml', 'utf8');
const routes = new Map<RegExp, string[]>();
let methods: string[] = [];
for (const line of spec.split('\n')) {
  const path = /^  \/([^:]+):/.exec(line);
  if (path) {
    methods = [];
    routes.set(new RegExp('^' + path[1].replace(/\{[^}]+\}/g, '[a-zA-Z0-9_-]+') + '$'), methods);
  }
  const method = /^    (get|post|delete|put|patch):/.exec(line);
  if (method) methods.push(method[1].toUpperCase());
}
const db = new Pool({ connectionString: env.DATABASE_URL });
const cache = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
const ops = new Operations(db, cache);
const recovery = new Recovery(db, ops);
const listener = cache.duplicate();
listener.on('pmessage', (_pattern, _channel, raw) => {
  const e = JSON.parse(raw);
  if (e.type === 'alert.missing_guide')
    void recovery.replacements(e.payload.departureId).catch(() => console.warn('Guide recommendations deferred'));
});
void listener.psubscribe('events:*');
const userFields = 'id,email,full_name AS "fullName",lower(role) AS role';
const legacyFields = `id,filename AS "fileName",sha256,rows_total AS "rowsTotal",rows_imported AS "rowsImported",rows_failed AS "rowsFailed",
   CASE WHEN rows_failed>0 AND rows_imported=0 THEN 'FAILED' ELSE 'COMPLETED' END AS status,imported_at AS "importedAt"`;
const hash = (s: string) => createHash('sha256').update(s).digest();
async function login(body: unknown) {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1).max(256) }).parse(body);
  const {
    rows: [account],
  } = await db.query('SELECT ' + userFields + ',password_hash FROM users WHERE email=$1', [email.toLowerCase()]);
  if (!account) fail('UNAUTHORIZED', 401);
  const { password_hash, ...user } = account;
  const valid =
    demo && email.endsWith('@demo.test')
      ? process.env.DEMO_PASSWORD && timingSafeEqual(hash(password), hash(process.env.DEMO_PASSWORD))
      : !email.toLowerCase().endsWith('@demo.test') &&
        /^[\da-f]{64}$/.test(password_hash) &&
        timingSafeEqual(hash(password), Buffer.from(password_hash, 'hex'));
  if (!valid) fail('UNAUTHORIZED', 401);
  return {
    accessToken: jwt.sign({ role: user.role, sub: user.id }, env.JWT_SECRET, { expiresIn: '1h' }),
    user,
    expiresIn: '3600',
    tokenType: 'Bearer',
  };
}
collectDefaultMetrics();
const latency = new Histogram({ name: 'api_duration_seconds', help: 'API latency', labelNames: ['method', 'status'] });
type Request = IncomingMessage & { body: unknown; ip: string };
@Controller()
class Gateway {
  @All('*')
  async handle(@Req() req: Request, @Res() res: ServerResponse) {
    const start = performance.now(),
      cid = z.string().uuid().safeParse(req.headers['x-correlation-id']).data ?? randomUUID();
    res.setHeader('X-Correlation-Id', cid);
    res.setHeader('Cache-Control', 'no-store');
    res.on('finish', () => {
      const ms = performance.now() - start;
      latency.observe({ method: req.method!, status: res.statusCode }, ms / 1000);
      console.log(
        JSON.stringify({ service: 'bff', correlationId: cid, status: res.statusCode, durationMs: Math.round(ms) }),
      );
    });
    const send = (body: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url!, 'http://localhost');
      if (url.pathname === '/metrics') {
        res.setHeader('Content-Type', register.contentType);
        res.end(await register.metrics());
        return;
      }
      if (url.pathname === '/api/docs') {
        res.setHeader('Content-Type', 'application/yaml');
        res.end(spec);
        return;
      }
      const method = req.method!;
      if (!url.pathname.startsWith('/api/v1/')) fail('NOT_FOUND', 404);
      const path = url.pathname.slice(8);
      if (path === 'health') return send({ status: 'ok' });
      if (
        ![...routes].some(([rx, m]) => rx.test(path) && m.includes(method)) &&
        !(path === 'demo/story-step' && method === 'POST')
      )
        fail('NOT_FOUND', 404);
      const limit = path === 'auth/login' ? 20 : path === 'concierge/query' ? 12 : env.RATE_LIMIT;
      const count = Number(
        await cache.eval(
          "local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],60) end;return n",
          1,
          'ratelimit:' + req.ip + ':' + limit,
        ),
      );
      if (count > limit) {
        res.setHeader('Retry-After', '60');
        fail('RATE_LIMITED', 429);
      }
      if (path === 'auth/login') return send(await login(req.body));
      const isPublic =
        method === 'GET' &&
        ((/^(tours|departures)(\/|$)/.test(path) && !path.endsWith('/pickup')) || path.startsWith('share/'));
      const auth = req.headers.authorization;
      const actor = isPublic ? undefined : authenticate(auth, env.JWT_SECRET);
      if (actor) authorize(path, method, actor.role, demo);
      const parts = path.split('/');
      const proxy = async (route: string, body: unknown = req.body) => {
        const target = env[server(route)];
        const headers: Record<string, string> = { 'content-type': 'application/json', 'x-correlation-id': cid };
        if (auth) headers.authorization = auth;
        if (typeof req.headers['idempotency-key'] === 'string')
          headers['idempotency-key'] = req.headers['idempotency-key'];
        const response = await fetch(target + '/api/v1/' + route + url.search, {
          method,
          headers,
          body: ['GET', 'HEAD'].includes(method) ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(20000),
        });
        const mode = response.headers.get('x-agent-mode');
        if (mode) res.setHeader('X-Agent-Mode', mode);
        return send(await response.json(), response.status);
      };
      if (parts[0] === 'share') return send(await recovery.read(parts[1]));
      if (!actor) return proxy(path);
      if (parts[0] === 'bookings' && parts[2] === 'share-link')
        return send(await recovery.share(actor, parts[1], req.body), 201);
      if (parts[0] === 'admin' && parts[3] === 'guide-replacements')
        return send(await recovery.replacements(parts[2], parts[4] ? { id: parts[4], by: actor.sub } : undefined));
      if (path === 'auth/me')
        return send((await db.query('SELECT ' + userFields + ' FROM users WHERE id=$1', [actor.sub])).rows[0]);
      if (path === 'stream') {
        const dep = uuid.parse(url.searchParams.get('departureId'));
        await ops.access(actor, dep);
        const sub = cache.duplicate();
        const close = () => {
          sub.disconnect();
          clearInterval(heartbeat);
          res.end();
        };
        const heartbeat = setInterval(() => {
          if (actor.exp * 1000 <= Date.now()) close();
          else res.write(': heartbeat\n\n');
        }, 10000);
        res.once('close', () => {
          clearInterval(heartbeat);
          sub.disconnect();
        });
        sub.on('message', async (_, raw) => {
          try {
            const e = JSON.parse(raw);
            if (
              ![
                'pickup.location.updated',
                'tour.status.changed',
                'departure.cancelled',
                'guide.arrived',
                'alert.missing_guide',
                'weather.decision.recorded',
                'departure.health.changed',
                'guide.replacement.approved',
              ].includes(e.type)
            )
              return;
            await ops.access(actor, dep);
            if (e.type === 'departure.cancelled' && actor.role === 'tourist')
              e.payload.affectedBookingIds = (
                await db.query('SELECT id FROM bookings WHERE user_id=$1 AND departure_id=$2', [actor.sub, dep])
              ).rows.map((b) => b.id);
            if (!res.writableEnded) res.write('id: ' + e.id + '\ndata: ' + JSON.stringify(e) + '\n\n');
          } catch {
            close();
          }
        });
        await sub.subscribe('events:' + dep);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
        res.write(': connected\n\n');
        return;
      }
      if (parts[0] === 'departures' && parts[2] === 'pickup') {
        await ops.access(actor, parts[1]);
        return send(await ops.pickup(parts[1]));
      }
      if (parts[0] === 'guide' && parts[1] === 'departures') return send(await ops.guide(actor, parts[2], parts[3]));
      if (path === 'admin/alerts') return send(await ops.alerts());
      if (path === 'admin/legacy/imports' && method === 'GET')
        return send(
          (await db.query('SELECT ' + legacyFields + ' FROM legacy_import_files ORDER BY imported_at DESC LIMIT 200'))
            .rows,
        );
      if (path === 'admin/audit-logs')
        return send(
          (
            await db.query(
              `SELECT id,actor_id AS "actorId",lower(actor_role) AS "actorRole",action,target_type AS "targetType",target_id AS "targetId",metadata-'response' AS metadata,created_at AS "createdAt" FROM audit_logs ORDER BY created_at DESC LIMIT 200`,
            )
          ).rows,
        );
      if (path === 'demo/reset') return send(await ops.reset());
      if (path === 'demo/start-gps')
        return send(await ops.gps(z.object({ departureId: uuid }).parse(req.body).departureId));
      if (path === 'demo/advance-time') {
        const { minutes } = z.object({ minutes: z.number().int().min(0).max(1440) }).parse(req.body);
        return send({ demoClockOffsetMinutes: await cache.incrby('demo:minutes', minutes) });
      }
      if (path === 'demo/trigger-missing-guide') return send(await ops.alerts(true));
      if (path === 'demo/import-legacy' || path === 'admin/legacy/imports') {
        const { fileName } = z.object({ fileName: z.string().regex(/^[a-zA-Z0-9_-]+\.csv$/) }).parse(
          path === 'admin/legacy/imports'
            ? {
                fileName: process.env.LEGACY_DEFAULT_FILE,
                ...z.object({ fileName: z.string().optional() }).parse(req.body ?? {}),
              }
            : req.body,
        );
        if (!process.env.LEGACY_URL || !process.env.LEGACY_DROP) fail('LEGACY_UNAVAILABLE', 503);
        const content = await readFile(join(process.env.LEGACY_DROP, fileName), 'utf8').catch(() =>
          fail('FILE_NOT_FOUND', 404),
        );
        const response = await fetch(process.env.LEGACY_URL + '/internal/legacy/upload', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ filename: fileName, content }),
        });
        if (!response.ok) fail('IMPORT_FAILED', 502);
        const { skippedDuplicate } = z.object({ skippedDuplicate: z.boolean() }).parse(await response.json());
        const summary = (
          await db.query('SELECT ' + legacyFields + ' FROM legacy_import_files WHERE sha256=$1', [
            createHash('sha256').update(content).digest('hex'),
          ])
        ).rows[0];
        if (!summary) fail('IMPORT_FAILED', 502);
        return send(skippedDuplicate ? { ...summary, status: 'DUPLICATE_SKIPPED' } : summary);
      }
      if (path === 'demo/story-step') {
        const step = await cache.incr('demo:story');
        const {
          rows: [dep],
        } = await db.query(
          "SELECT d.id FROM departures d JOIN tours t ON t.id=d.tour_id WHERE d.status='SCHEDULED' AND t.category='BOAT' AND d.seats_remaining>0 AND d.starts_at>now() ORDER BY d.starts_at,d.id LIMIT 1",
        );
        if (step === 1 && dep) {
          await cache.set('demo:target', dep.id);
          return send(await ops.gps(dep.id));
        }
        if (step === 2) return send(await ops.alerts(true));
        if (step === 3)
          return proxy('demo/inject-weather', { departureId: await cache.get('demo:target'), scenario: 'ROUGH_SEA' });
        return send({ step, finished: true });
      }
      return proxy(path);
    } catch (e) {
      if (e instanceof HttpException) return send(e.getResponse(), e.getStatus());
      if (e instanceof z.ZodError)
        return send({ error: { code: 'INVALID_REQUEST', message: 'Check the request fields' } }, 400);
      return send({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' } }, 503);
    }
  }
}
@Module({ controllers: [Gateway] })
class App {
  async onApplicationShutdown() {
    listener.disconnect();
    cache.disconnect();
    await db.end();
  }
}
const app = await NestFactory.create(App, { logger: ['warn', 'error'] });
app.enableCors({ origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',') });
app.use(trace(cache, 'bff'));
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT ?? 3000));
