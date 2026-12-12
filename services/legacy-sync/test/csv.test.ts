import { describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { parseLegacyCsv } from '../src/csv-parser.js';

describe('Slice 5: Legacy CSV Validation, SHA-256 Checksum & Dead-Letter Routing', () => {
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
});
