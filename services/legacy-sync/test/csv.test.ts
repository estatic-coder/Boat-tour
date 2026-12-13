import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEMO_IDS } from '@excursions/shared-types';
import { buildErrorsCsv, parseLegacyCsv } from '../src/csv-parser.js';
import { LegacySyncService } from '../src/legacy-sync.service.js';

describe('Slice 5: Legacy CSV Validation, Idempotency & Dead-Letter Routing', () => {
  it('parses valid rows and isolates malformed rows for legacy_dead_letters with stable sha256', () => {
    const csv = [
      'external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language',
      `JAVA-1,${DEMO_IDS.departures.alleppeyCoveredAlt},ravi@example.com,Ravi Menon,2,3700,en`,
      `JAVA-BAD,${DEMO_IDS.departures.alleppeyCoveredAlt},not-an-email,Bad Row,-2,0,en`,
    ].join('\n');

    const res1 = parseLegacyCsv(csv);
    const res2 = parseLegacyCsv(csv);

    expect(res1.sha256).toBe(res2.sha256);
    expect(res1.validRows).toHaveLength(1);
    expect(res1.validRows[0].data.external_ref).toBe('JAVA-1');
    expect(res1.invalidRows).toHaveLength(1);
    expect(res1.invalidRows[0].rowNumber).toBe(3);
  });

  it('skips duplicate file checksums and upserts idempotently on external_ref without double seat decrement', async () => {
    const csv = [
      'external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language',
      `JAVA-EXIST-1,${DEMO_IDS.departures.alleppeyCoveredAlt},ravi@example.com,Ravi Menon,2,3700,en`,
    ].join('\n');

    const svcDup = Object.create(LegacySyncService.prototype) as any;
    svcDup.pool = {
      query: vi.fn(async () => ({ rows: [{ id: 'already-imported-file' }] })),
    };
    const dupRes = await svcDup.importCsvContent('dup.csv', csv);
    expect(dupRes.skippedDuplicate).toBe(true);
    expect(dupRes.imported).toBe(0);

    const updateSeatsSpy = vi.fn();
    const svcIdem = Object.create(LegacySyncService.prototype) as any;
    svcIdem.redis = { keys: vi.fn(async () => []), set: vi.fn(), del: vi.fn() };
    svcIdem.pool = {
      query: vi.fn(async () => ({ rows: [] })),
      connect: vi.fn(async () => ({
        release: vi.fn(),
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM departures')) return { rows: [{ id: DEMO_IDS.departures.alleppeyCoveredAlt, seats_remaining: 8, status: 'SCHEDULED' }] };
          if (sql.includes('FROM bookings WHERE external_ref')) return { rows: [{ id: 'existing-booking-id' }] };
          if (sql.includes('UPDATE departures SET seats_remaining')) updateSeatsSpy();
          return { rows: [] };
        }),
      })),
    };
    const idemRes = await svcIdem.importCsvContent('new.csv', csv);
    expect(idemRes.skippedDuplicate).toBe(false);
    expect(idemRes.imported).toBe(1);
    expect(updateSeatsSpy).not.toHaveBeenCalled();
  });

  it('builds an errors CSV containing only parser-invalid rows with reasons', () => {
    const parsed = parseLegacyCsv(
      [
        'external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language',
        `JAVA-BAD,${DEMO_IDS.departures.alleppeyCoveredAlt},not-an-email,Bad Row,-2,0,en`,
      ].join('\n'),
    );
    const csv = buildErrorsCsv(parsed.invalidRows);
    expect(csv.startsWith('row_number,error_reason,external_ref')).toBe(true);
    expect(csv).toContain('JAVA-BAD');
    expect(csv).toContain('guest_email');
    expect(csv.trim().split('\n')).toHaveLength(2);
  });

  it('metricsText exposes DB-derived prometheus gauges', async () => {
    const svc = Object.create(LegacySyncService.prototype) as any;
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM legacy_dead_letters')) return { rows: [{ n: '4' }] };
        if (sql.includes('sum(rows_imported)')) return { rows: [{ s: '11' }] };
        return { rows: [{ n: '3' }] };
      }),
    };
    const text = await svc.metricsText();
    expect(text).toContain('excursions_legacy_import_files 3');
    expect(text).toContain('excursions_legacy_rows_imported 11');
    expect(text).toContain('excursions_legacy_dead_letters 4');
    expect(text).toContain('excursions_service_up 1');
    expect(text).toContain('# TYPE excursions_legacy_import_files gauge');
  });

  it('pollDirectory moves a checksum-duplicate file to processed/ and empties the outbox', async () => {
    const root = mkdtempSync(join(tmpdir(), 'legacy-sync-'));
    const outboxDir = join(root, 'outbox');
    const inboxDir = join(root, 'inbox');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(outboxDir, { recursive: true });
    const csv = [
      'external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language',
      `JAVA-DUP,${DEMO_IDS.departures.alleppeyCoveredAlt},ravi@example.com,Ravi Menon,1,1850,en`,
    ].join('\n');
    writeFileSync(join(outboxDir, 'dup.csv'), csv, 'utf8');

    const svc = Object.create(LegacySyncService.prototype) as any;
    svc.outboxDir = outboxDir;
    svc.inboxDir = inboxDir;
    svc.redis = { keys: vi.fn(async () => []), set: vi.fn(), del: vi.fn() };
    svc.pool = {
      query: vi.fn(async (sql: string) =>
        sql.includes('legacy_import_files') ? { rows: [{ id: 'already-imported' }] } : { rows: [] },
      ),
    };

    const res = await svc.pollDirectory();
    expect(res.filesProcessed).toBe(1);
    expect(res.results[0].skippedDuplicate).toBe(true);
    expect(existsSync(join(outboxDir, 'dup.csv'))).toBe(false);
    expect(existsSync(join(root, 'processed', 'dup.csv'))).toBe(true);
    expect(readFileSync(join(root, 'processed', 'dup.csv'), 'utf8')).toBe(csv);
  });
});
