import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, '..', '..', '..', 'packages', 'contracts', 'fixtures');
const outFile = join(__dirname, '..', 'src', 'api', 'fixtures.generated.ts');

const readJson = (name) => JSON.parse(readFileSync(join(fixturesDir, name), 'utf8'));

const bundle = {
  toursSearch: readJson('tours.search.json'),
  weatherDecision: readJson('admin.weather-decision.json'),
  alerts: readJson('admin.alerts.json'),
  auditLogs: readJson('admin.audit-logs.json'),
  legacyImports: readJson('admin.legacy-imports.json'),
  notifications: readJson('notifications.list.json'),
  streamPickupEvent: readJson('stream.pickup-event.json'),
  // V2 Stage 0b contract fixtures
  healthGo: readJson('departures.health.go.json'),
  healthWatch: readJson('departures.health.watch.json'),
  healthAtRisk: readJson('departures.health.at-risk.json'),
  weatherGuard: readJson('bookings.weather-guard.json'),
  decisionReceiptVerified: readJson('decisions.receipt.verified.json'),
  decisionReceiptTampered: readJson('decisions.receipt.tampered.json'),
  verifyChainValid: readJson('decisions.verify-chain.valid.json'),
  verifyChainTampered: readJson('decisions.verify-chain.tampered.json'),
  conciergeSimulation: readJson('concierge.query.simulation.json'),
  conciergeGemini: readJson('concierge.query.gemini.json'),
  waitlistJoin: readJson('waitlist.join.json'),
  waitlistOffers: readJson('waitlist.offers.json'),
  waitlistAccept: readJson('waitlist.accept.json'),
  recoveryMetrics: readJson('admin.recovery-metrics.json'),
  guideReplacements: readJson('admin.guide-replacements.json'),
  ticketsPublicKey: readJson('tickets.public-key.json'),
  guideOfflineBundle: readJson('guide.offline-bundle.json'),
  guideCheckinsSync: readJson('guide.checkins-sync.json'),
  bookingsShareLink: readJson('bookings.share-link.json'),
  sharePickupValid: readJson('share.pickup.valid.json'),
  sharePickupExpired: readJson('share.pickup.expired.json'),
  // V2.1 Stage 0c contract fixtures (F10 + F11)
  departureRoute: readJson('departures.route.json'),
  tripBoarding: readJson('departures.trip.boarding.json'),
  tripCruising: readJson('departures.trip.cruising.json'),
  tripApproaching: readJson('departures.trip.approaching.json'),
  tripArrived: readJson('departures.trip.arrived.json'),
  tripCompleted: readJson('departures.trip.completed.json'),
  voiceConsentPut: readJson('voice-consent.put.json'),
  voiceCallRespond: readJson('voice.call.respond.json'),
  adminVoiceCampaigns: readJson('admin.voice-campaigns.json'),
  adminVoiceCampaignDetail: readJson('admin.voice-campaign.detail.json'),
  guideAlertsSummary: readJson('guide.alerts-summary.json'),
  guideCallResponses: readJson('guide.call-responses.json'),
  guideWaitGrace: readJson('guide.wait-grace.json'),
  demoSail: readJson('demo.sail.json'),
  demoTriggerArrivalCalls: readJson('demo.trigger-arrival-calls.json'),
};

const content = `// Auto-generated from packages/contracts/fixtures/*.json (read-only)\nexport const CONTRACT_FIXTURES = ${JSON.stringify(bundle, null, 2)};\n`;
writeFileSync(outFile, content, 'utf8');
console.log('Generated', outFile);
