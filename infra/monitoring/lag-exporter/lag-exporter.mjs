#!/usr/bin/env node
/**
 * Kafka/Redpanda consumer-lag exporter.
 * Modes: (a) container sidecar (default in compose monitoring profile):
 * shells out to local `rpk` binary with RPK_KAFKA_BROKERS=redpanda:9092.
 * (b) host-run from repo root: polls via `docker compose exec redpanda rpk`.
 * Serves Prometheus text on :9101 (LAG_EXPORTER_PORT).
 * Gauge: kafka_consumergroup_lag{group} = rpk TOTAL-LAG.
 */
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const PORT = Number(process.env.LAG_EXPORTER_PORT ?? 9101);
const CACHE_MS = 5000;
let cache = { at: 0, body: '' };

async function rpk(args) {
  const brokers = process.env.RPK_KAFKA_BROKERS;
  const fullArgs = brokers ? [...args, '--brokers', brokers] : args;
  if (brokers) {
    const { stdout } = await execFileP('rpk', fullArgs, { timeout: 8000, env: { ...process.env } });
    return stdout;
  }
  const { stdout } = await execFileP(
    'docker',
    ['compose', 'exec', '-T', 'redpanda', 'rpk', ...fullArgs],
    { timeout: 8000, cwd: process.cwd() },
  );
  return stdout;
}

async function collect() {
  const lines = [];
  let up = 1;
  try {
    const listOut = await rpk(['group', 'list']);
    const groups = listOut
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/)[1])
      .filter(Boolean);
    lines.push('# HELP kafka_consumergroup_lag Total lag (produced - consumed) per consumer group.');
    lines.push('# TYPE kafka_consumergroup_lag gauge');
    for (const g of groups) {
      try {
        const desc = await rpk(['group', 'describe', g]);
        const m = desc.match(/TOTAL-LAG\s+(\d+)/);
        lines.push(`kafka_consumergroup_lag{group="${g}"} ${m ? m[1] : 0}`);
      } catch {
        /* group vanished between list and describe */
      }
    }
  } catch {
    up = 0;
  }
  lines.push('# HELP excursions_lag_exporter_up 1 when last rpk poll succeeded.');
  lines.push('# TYPE excursions_lag_exporter_up gauge');
  lines.push(`excursions_lag_exporter_up ${up}`);
  return lines.join('\n') + '\n';
}

const server = createServer(async (req, res) => {
  if (req.url !== '/metrics') {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found\n');
    return;
  }
  if (Date.now() - cache.at > CACHE_MS) {
    cache = { at: Date.now(), body: await collect() };
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
  res.end(cache.body);
});
server.listen(PORT, '0.0.0.0', () => console.log(`lag-exporter listening on :${PORT}`));
