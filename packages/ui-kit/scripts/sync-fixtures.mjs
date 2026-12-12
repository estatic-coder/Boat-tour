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
};

const content = `// Auto-generated from packages/contracts/fixtures/*.json (read-only)\nexport const CONTRACT_FIXTURES = ${JSON.stringify(bundle, null, 2)};\n`;
writeFileSync(outFile, content, 'utf8');
console.log('Generated', outFile);
