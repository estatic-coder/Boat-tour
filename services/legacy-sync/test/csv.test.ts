import { describe, expect, it, vi } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { parseLegacyCsv } from '../src/csv-parser.js';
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
});
