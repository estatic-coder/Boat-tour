#!/usr/bin/env node
/**
 * GPS simulator CLI.
 *   node dist/cli.js [--route alleppey|munnar|trivandrum] [--departureId UUID]
 *                    [--ticks N] [--interval-ms MS] [--accelerated]
 *                    [--redpanda host:port] [--topic NAME]
 * Default sink: stdout JSON-lines (one pickup.location.updated envelope per line).
 * --redpanda publishes to Redpanda/Kafka topic (KafkaJS resolved from workspace).
 * The BFF demo endpoint POST /api/v1/demo/start-gps drives the in-app simulator
 * (tracking-ops); this standalone tool is for ops/demo scripting and load tests.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { GpsSimulator, type EventSink } from './simulator.js';
import type { RouteWaypoint } from './interpolate.js';

interface RouteFile {
  id: string;
  label: string;
  defaultSpeedKmh: number;
  waypoints: RouteWaypoint[];
}

// Demo departure defaults mirror packages/shared-types DEMO_IDS.
const DEFAULT_DEPARTURES: Record<string, string> = {
  alleppey: '44444444-4444-4444-8444-444444444401',
  munnar: '44444444-4444-4444-8444-444444444403',
  trivandrum: '44444444-4444-4444-8444-444444444404',
};

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

async function kafkaSink(brokers: string[], topic: string): Promise<EventSink> {
  const here = dirname(fileURLToPath(import.meta.url));
  const repoRoot = join(here, '..', '..', '..');
  let KafkaJS: any;
  for (const anchor of ['packages/observability/package.json', 'services/tracking-ops/package.json', 'services/catalog-booking/package.json', 'package.json']) {
    try {
      KafkaJS = createRequire(join(repoRoot, anchor, '..', 'noop.js'))('kafkajs');
      break;
    } catch {
      /* next anchor */
    }
  }
  if (!KafkaJS) throw new Error('kafkajs not resolvable from workspace (run pnpm install); use stdout sink instead.');
  const kafka = new KafkaJS.Kafka({ clientId: 'gps-simulator', brokers });
  const producer = kafka.producer();
  await producer.connect();
  console.error(`[gps-simulator] connected to Redpanda/Kafka brokers=${brokers.join(',')} topic=${topic}`);
  const sink = async (event: { key: string }) => {
    await producer.send({
      topic,
      messages: [{ key: event.key, value: JSON.stringify(event) }],
    });
  };
  (sink as unknown as { close: () => Promise<void> }).close = () => producer.disconnect();
  return sink;
}

async function main(): Promise<void> {
  const routeId = arg('route', 'alleppey')!;
  const here = dirname(fileURLToPath(import.meta.url));
  const routePath = join(here, '..', 'routes', `${routeId}.json`);
  const route = JSON.parse(readFileSync(routePath, 'utf8')) as RouteFile;
  const departureId = arg('departureId', DEFAULT_DEPARTURES[routeId])!;
  const ticksArg = arg('ticks');
  const intervalMs = Number(arg('interval-ms', '3000'));
  const accelerated = flag('accelerated');
  const brokersArg = arg('redpanda');
  const topic = arg('topic', 'pickup.location.updated') ?? 'pickup.location.updated';

  const sim = new GpsSimulator({
    routeId: route.id,
    waypoints: route.waypoints,
    departureId,
    speedKmh: route.defaultSpeedKmh,
    speedMultiplier: accelerated ? 60 : 1,
  });

  let sink: EventSink = (event) => {
    console.log(JSON.stringify(event));
  };
  if (brokersArg) {
    sink = await kafkaSink(brokersArg.split(','), topic);
  }

  console.error(
    `[gps-simulator] route=${route.id} departure=${departureId} intervalMs=${intervalMs} accelerated=${accelerated} sink=${brokersArg ? 'redpanda' : 'stdout'}`,
  );
  // Pause/resume: SIGUSR2 pauses virtual progression, SIGCONT resumes.
  process.on('SIGUSR2', () => {
    sim.pause();
    console.error('[gps-simulator] paused (SIGUSR2); send SIGCONT to resume');
  });
  process.on('SIGCONT', () => {
    sim.resume();
    console.error('[gps-simulator] resumed (SIGCONT)');
  });

  const startedAt = Date.now();
  const elapsed = () => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
  const result = await sim.run(
    async (event) => {
      if (brokersArg) {
        const gs = 'guideStatus' in event.payload ? event.payload.guideStatus : '-';
        const eta = 'etaMinutes' in event.payload ? `${event.payload.etaMinutes}min` : '-';
        console.error(`[gps-simulator] t=${elapsed()} published ${event.type} guideStatus=${gs} eta=${eta}`);
      }
      await sink(event);
    },
    { tickMs: intervalMs, maxTicks: ticksArg ? Number(ticksArg) : undefined },
  );
  await (sink as unknown as { close?: () => Promise<void> }).close?.().catch(() => undefined);
  console.error(`[gps-simulator] done ticks=${result.ticks} finalStatus=${result.finalStatus} elapsed=${elapsed()}`);
}

main().catch((err) => {
  console.error(`[gps-simulator] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
