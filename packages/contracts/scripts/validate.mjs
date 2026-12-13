#!/usr/bin/env node
/**
 * Stage 0 proposal validator (Node stdlib only - no installs required).
 * - Parses every JSON artifact (schemas + fixtures).
 * - Checks the events envelope keys and the stream fixture shape.
 * - Checks openapi.yaml has no tabs and declares the required top-level keys
 *   and every prompt-required path. NOTE: no YAML parser exists on this host
 *   (no pyyaml/yq/ruby), so YAML is structurally linted, not fully parsed.
 *   Disclosed honestly in docs/walkthroughs/opencode-stage0.md.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const check = (cond, msg) => { if (!cond) errors.push(msg); };

const requiredPaths = [
  '/auth/login', '/auth/me', '/tours', '/tours/{tourId}', '/departures', '/departures/{departureId}',
  '/bookings', '/bookings/{bookingId}', '/bookings/{bookingId}/reschedule', '/bookings/{bookingId}/refund',
  '/tickets/{ticketId}', '/tickets/verify', '/tickets/{ticketId}/check-in',
  '/guide/departures', '/guide/departures/{departureId}/manifest',
  '/guide/departures/{departureId}/arrived', '/guide/departures/{departureId}/ready',
  '/admin/weather/decisions', '/admin/weather/decisions/{decisionId}',
  '/admin/weather/decisions/{decisionId}/override', '/admin/weather/decisions/{decisionId}/approve',
  '/admin/alerts', '/admin/audit-logs', '/admin/legacy/imports',
  '/notifications', '/demo/reset', '/demo/inject-weather', '/demo/advance-time',
  '/demo/trigger-missing-guide', '/demo/import-legacy', '/demo/start-gps', '/stream',
  '/departures/{departureId}/health', '/bookings/{bookingId}/weather-guard',
  '/decisions/{decisionId}/receipt', '/decisions/verify-chain', '/concierge/query',
  '/waitlist', '/waitlist/{entryId}', '/waitlist/offers',
  '/waitlist/offers/{offerId}/accept', '/waitlist/offers/{offerId}/decline',
  '/admin/recovery-metrics', '/admin/departures/{departureId}/guide-replacements',
  '/admin/departures/{departureId}/guide-replacements/{recommendationId}/approve',
  '/guide/offline-bundle', '/tickets/public-key', '/guide/checkins/sync',
  '/bookings/{bookingId}/share-link', '/share/{token}',
];
const requiredEventTypes = [
  'seat.booked', 'booking.confirmed', 'booking.cancelled', 'departure.cancelled',
  'tour.status.changed', 'guide.arrived', 'pickup.location.updated', 'ticket.checked_in',
  'alert.missing_guide', 'weather.decision.recorded',
  'departure.health.changed', 'waitlist.offer.created', 'waitlist.offer.accepted',
  'guide.replacement.recommended', 'guide.replacement.approved', 'checkin.synced',
];

function loadJson(rel) {
  try { return JSON.parse(readFileSync(join(root, rel), 'utf8')); }
  catch (e) { errors.push(`${rel}: invalid JSON (${e.message})`); return null; }
}

// JSON schemas
const events = loadJson('events.schema.json');
const risk = loadJson('risk-thresholds.schema.json');
const decision = loadJson('agent-decision.schema.json');
check(events?.$defs?.EventEnvelope?.required?.join(',') === 'id,type,version,key,occurredAt,payload', 'events.schema.json: envelope keys must be id,type,version,key,occurredAt,payload');
for (const t of requiredEventTypes) {
  check(JSON.stringify(events ?? '').includes(`"${t}"`), `events.schema.json: missing event type ${t}`);
}
check(risk?.properties?.tourTypes?.properties?.boat != null, 'risk-thresholds.schema.json: missing boat thresholds');
check(decision?.properties?.agentMode?.enum?.join(',') === 'GEMINI,SIMULATION', 'agent-decision.schema.json: agentMode enum mismatch');

// Fixtures: every file must parse; stream fixture must match envelope.
const fixDir = join(root, 'fixtures');
const fixtures = readdirSync(fixDir).filter((f) => f.endsWith('.json')).sort();
check(fixtures.length >= 25, `expected >=25 fixtures, found ${fixtures.length}`);
for (const f of fixtures) loadJson(`fixtures/${f}`);
const stream = loadJson('fixtures/stream.pickup-event.json');
check(stream?.type === 'pickup.location.updated' && typeof stream?.payload?.lat === 'number', 'stream fixture: envelope/payload mismatch');
const login = loadJson('fixtures/auth.login.json');
check(login?.user?.role === 'tourist', 'auth.login fixture: role must be lowercase tourist');

// openapi.yaml structural lint
const yaml = readFileSync(join(root, 'openapi.yaml'), 'utf8');
check(!yaml.includes('\t'), 'openapi.yaml: contains tab characters');
for (const k of ['openapi:', 'info:', 'paths:', 'components:']) check(yaml.includes(k), `openapi.yaml: missing top-level key ${k}`);
for (const p of requiredPaths) check(yaml.includes(`  ${p}:`), `openapi.yaml: missing path ${p}`);
for (const e of ['SCHEDULED', 'AT_RISK', 'DEPARTED', 'CHECKED_IN', 'NOT_STARTED', 'SIMULATION', 'RECOMMENDED', 'OVERRIDDEN']) {
  check(yaml.includes(e), `openapi.yaml: missing enum value ${e}`);
}
check(yaml.includes('Idempotency-Key'), 'openapi.yaml: missing Idempotency-Key parameter');

if (errors.length > 0) {
  console.error(`VALIDATION FAILED (${errors.length} problem(s)):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`VALIDATION OK: ${fixtures.length} fixtures parsed; 3 JSON schemas parsed; openapi.yaml structural lint passed (${requiredPaths.length} required paths, ${requiredEventTypes.length} event types).`);
console.log('NOTE: openapi.yaml was linted structurally (no YAML parser on host); JSON artifacts were fully parsed.');
