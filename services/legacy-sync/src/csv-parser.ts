import { createHash } from 'node:crypto';
import { z } from 'zod';

export const LegacyCsvRowSchema = z.object({
  external_ref: z.string().min(3),
  departure_id: z.string().uuid(),
  guest_email: z.string().email(),
  guest_name: z.string().min(2),
  seats: z.coerce.number().int().min(1).max(20),
  amount_inr: z.coerce.number().int().min(0),
  language: z.enum(['en', 'ml', 'hi', 'fr']),
});

export type LegacyCsvRow = z.infer<typeof LegacyCsvRowSchema>;

export interface ParsedCsvResult {
  sha256: string;
  validRows: Array<{ rowNumber: number; data: LegacyCsvRow }>;
  invalidRows: Array<{ rowNumber: number; rawRow: Record<string, string>; errorReason: string }>;
}

export function parseLegacyCsv(content: string): ParsedCsvResult {
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { sha256, validRows: [], invalidRows: [] };
  }
  const headers = lines[0].split(',').map((h) => h.trim());
  const validRows: ParsedCsvResult['validRows'] = [];
  const invalidRows: ParsedCsvResult['invalidRows'] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      raw[h] = cols[idx] ?? '';
    });
    const check = LegacyCsvRowSchema.safeParse(raw);
    if (check.success) {
      validRows.push({ rowNumber: i + 1, data: check.data });
    } else {
      invalidRows.push({
        rowNumber: i + 1,
        rawRow: raw,
        errorReason: check.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; '),
      });
    }
  }
  return { sha256, validRows, invalidRows };
}

const ERRORS_HEADER = 'row_number,error_reason,external_ref,departure_id,guest_email,guest_name,seats,amount_inr,language';

function csvField(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Errors CSV for parser-invalid rows (written next to files moved to /failed).
 * DB-level dead letters (unknown departure, insufficient seats, cancelled
 * departure) stay in legacy_dead_letters and surface via GET legacy status.
 */
export function buildErrorsCsv(
  invalidRows: ParsedCsvResult['invalidRows'],
): string {
  const lines = invalidRows.map((r) =>
    [
      String(r.rowNumber),
      r.errorReason,
      r.rawRow.external_ref ?? '',
      r.rawRow.departure_id ?? '',
      r.rawRow.guest_email ?? '',
      r.rawRow.guest_name ?? '',
      r.rawRow.seats ?? '',
      r.rawRow.amount_inr ?? '',
      r.rawRow.language ?? '',
    ]
      .map(csvField)
      .join(','),
  );
  return [ERRORS_HEADER, ...lines].join('\n') + '\n';
}
