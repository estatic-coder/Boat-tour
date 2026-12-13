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
  '/departures/{departureId}/route', '/departures/{departureId}/trip',
  '/me/voice-consent', '/users/me/voice-preferences', '/voice/calls/{callId}/respond',
  '/admin/voice-campaigns', '/admin/voice-campaigns/{campaignId}',
  '/admin/voice-campaigns/{campaignId}/retry-failed',
  '/guide/departures/{departureId}/call-responses',
  '/guide/departures/{departureId}/alerts-summary', '/guide/departures/{departureId}/wait-grace',
  '/webhooks/voice/status', '/webhooks/voice/dtmf', '/demo/sail', '/demo/trigger-arrival-calls',
];
const requiredEventTypes = [
  'seat.booked', 'booking.confirmed', 'booking.cancelled', 'departure.cancelled',
  'tour.status.changed', 'guide.arrived', 'pickup.location.updated', 'ticket.checked_in',
  'alert.missing_guide', 'weather.decision.recorded',
  'departure.health.changed', 'waitlist.offer.created', 'waitlist.offer.accepted',
  'guide.replacement.recommended', 'guide.replacement.approved', 'checkin.synced',
  'boat.approaching', 'voice.campaign.started', 'voice.call.status.changed',
  'voice.call.response.received', 'voice.campaign.completed', 'trip.phase.changed',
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

// --- Stage 0b drift + secret checks ---
// Drift 1: every $ref'd schema must be defined in components.
const yamlText = readFileSync(join(root, 'openapi.yaml'), 'utf8');
const refs = new Set([...yamlText.matchAll(/#\/components\/schemas\/([A-Za-z0-9_]+)/g)].map((m) => m[1]));
const defs = new Set([...yamlText.matchAll(/^ {4}([A-Z][A-Za-z0-9_]*):/gm)].map((m) => m[1]));
for (const r of refs) check(defs.has(r), `openapi.yaml: schema $ref "${r}" has no definition (contract drift)`);
// Drift 2: every v2 path has a fixture (explicit coverage map).
const FIXTURE_COVERAGE = [
  ['/departures/{departureId}/health', 'departures.health.go.json'],
  ['/bookings/{bookingId}/weather-guard', 'bookings.weather-guard.json'],
  ['/decisions/{decisionId}/receipt', 'decisions.receipt.verified.json'],
  ['/decisions/verify-chain', 'decisions.verify-chain.valid.json'],
  ['/concierge/query', 'concierge.query.simulation.json'],
  ['/waitlist', 'waitlist.join.json'],
  ['/waitlist/offers', 'waitlist.offers.json'],
  ['/waitlist/offers/{offerId}/accept', 'waitlist.accept.json'],
  ['/admin/recovery-metrics', 'admin.recovery-metrics.json'],
  ['/admin/departures/{departureId}/guide-replacements', 'admin.guide-replacements.json'],
  ['/guide/offline-bundle', 'guide.offline-bundle.json'],
  ['/tickets/public-key', 'tickets.public-key.json'],
  ['/guide/checkins/sync', 'guide.checkins-sync.json'],
  ['/bookings/{bookingId}/share-link', 'bookings.share-link.json'],
  ['/share/{token}', 'share.pickup.valid.json'],
  ['/departures/{departureId}/route', 'departures.route.json'],
  ['/departures/{departureId}/trip', 'departures.trip.cruising.json'],
  ['/me/voice-consent', 'voice-consent.put.json'],
  ['/users/me/voice-preferences', 'voice-consent.put.json'],
  ['/voice/calls/{callId}/respond', 'voice.call.respond.json'],
  ['/admin/voice-campaigns', 'admin.voice-campaigns.json'],
  ['/admin/voice-campaigns/{campaignId}', 'admin.voice-campaign.detail.json'],
  ['/guide/departures/{departureId}/call-responses', 'guide.call-responses.json'],
  ['/guide/departures/{departureId}/alerts-summary', 'guide.alerts-summary.json'],
  ['/guide/departures/{departureId}/wait-grace', 'guide.wait-grace.json'],
  ['/webhooks/voice/status', 'webhooks.voice-status.json'],
  ['/webhooks/voice/dtmf', 'webhooks.voice-dtmf.json'],
  ['/demo/sail', 'demo.sail.json'],
  ['/demo/trigger-arrival-calls', 'demo.trigger-arrival-calls.json'],
];
for (const [p, f] of FIXTURE_COVERAGE) {
  check(yamlText.includes(`  ${p}:`), `openapi.yaml: missing v2 path ${p}`);
  try { readFileSync(join(fixDir, f), 'utf8'); } catch { errors.push(`fixtures: missing coverage for ${p} (expected ${f})`); }
}
// Secret scan over fixtures (public fixture values only; private keys/JWTs forbidden).
const SECRET_PATTERNS = [
  // Built by concatenation so this validator does not itself trip secret scanners.
  new RegExp('BEGIN ' + '(RSA |EC |OPENSSH )?' + 'PRIVATE KEY'),
  /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
  /sk-or-v1-[A-Za-z0-9]+/,
  /sk-proj-[A-Za-z0-9]+/,
  /AKIA[0-9A-Z]{16}/,
  // Unmasked Indian mobile numbers (fixtures must use masked +91*****1234 forms only).
  /\+91[6-9]\d{9}/,
];
for (const f of fixtures) {
  const text = readFileSync(join(fixDir, f), 'utf8');
  for (const re of SECRET_PATTERNS) check(!re.test(text), `fixtures/${f}: secret-like pattern matched ${re} (blocked in CI)`);
}

if (errors.length > 0) {
  console.error(`VALIDATION FAILED (${errors.length} problem(s)):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`VALIDATION OK: ${fixtures.length} fixtures parsed; 3 JSON schemas parsed; openapi.yaml structural lint passed (${requiredPaths.length} required paths, ${requiredEventTypes.length} event types).`);
console.log('NOTE: openapi.yaml was linted structurally (no YAML parser on host); JSON artifacts were fully parsed.');
