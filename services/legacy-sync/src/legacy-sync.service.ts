import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { Pool } from 'pg';
import { OutboxRelay, StructuredLogger, createEventEnvelope, createPgPool, insertOutboxEvent } from '@excursions/observability';
import { buildErrorsCsv, parseLegacyCsv } from './csv-parser.js';

@Injectable()
export class LegacySyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new StructuredLogger('legacy-sync');
  private readonly pool: Pool = createPgPool();
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  private readonly outboxRelay = new OutboxRelay(this.pool, this.logger, 'legacy-sync-outbox');
  private readonly outboxDir = process.env.LEGACY_OUTBOX_DIR ?? '/app/legacy-io/outbox';
  private readonly inboxDir = process.env.LEGACY_INBOX_DIR ?? '/app/legacy-io/inbox';
  private pollTimer: NodeJS.Timeout | null = null;

  async onModuleInit(): Promise<void> {
    mkdirSync(this.outboxDir, { recursive: true });
    mkdirSync(this.inboxDir, { recursive: true });
    await this.outboxRelay.start();
    this.pollTimer = setInterval(() => void this.pollDirectory().catch(() => undefined), 15000);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pollTimer) clearInterval(this.pollTimer);
    await this.outboxRelay.stop();
    await this.redis.quit();
    await this.pool.end();
  }

  async health() {
    await this.pool.query('SELECT 1');
    return { status: 'ok', service: 'legacy-sync' };
  }

  async pollDirectory() {
    if (!existsSync(this.outboxDir)) return { filesProcessed: 0, results: [] };
    const files = readdirSync(this.outboxDir).filter((f) => f.endsWith('.csv')).sort();
    const results = [];
    for (const file of files) {
      const content = readFileSync(join(this.outboxDir, file), 'utf8');
      const result = await this.importCsvContent(file, content);
      results.push(result);
      this.moveProcessedFile(file, content, result);
    }
    await this.exportReconciledManifest();
    return { filesProcessed: results.length, results };
  }

  /**
   * Move a polled file out of the outbox: /processed on clean import or
   * checksum-duplicate skip, /failed (+ sibling .errors.csv) when the import
   * produced dead letters. Env: LEGACY_PROCESSED_DIR / LEGACY_FAILED_DIR,
   * defaulting to siblings of the outbox directory.
   */
  moveProcessedFile(
    file: string,
    content: string,
    result: { skippedDuplicate?: boolean; deadLetters?: number },
  ): string {
    const base = dirname(this.outboxDir);
    const processedDir = process.env.LEGACY_PROCESSED_DIR ?? join(base, 'processed');
    const failedDir = process.env.LEGACY_FAILED_DIR ?? join(base, 'failed');
    const hasFailures = !result.skippedDuplicate && (result.deadLetters ?? 0) > 0;
    const destDir = hasFailures ? failedDir : processedDir;
    mkdirSync(destDir, { recursive: true });
    const src = join(this.outboxDir, file);
    const dest = join(destDir, basename(file));
    renameSync(src, dest);
    if (hasFailures) {
      const parsed = parseLegacyCsv(content);
      writeFileSync(join(destDir, `${basename(file)}.errors.csv`), buildErrorsCsv(parsed.invalidRows), 'utf8');
    }
    return dest;
  }

  async importCsvContent(filename: string, content: string) {
    const parsed = parseLegacyCsv(content);
    const dup = await this.pool.query<{ id: string }>(
      'SELECT id FROM legacy_import_files WHERE sha256 = $1',
      [parsed.sha256],
    );
    if (dup.rows[0]) {
      return { filename, sha256: parsed.sha256, skippedDuplicate: true, imported: 0, deadLetters: 0 };
    }

    const fileId = randomUUID();
    let importedCount = 0;
    const deadLetters: Array<{ rowNumber: number; rawRow: Record<string, string>; errorReason: string }> = [
      ...parsed.invalidRows,
    ];

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO legacy_import_files (id, filename, sha256, rows_total, rows_imported, rows_failed)
         VALUES ($1, $2, $3, $4, 0, 0)`,
        [fileId, filename, parsed.sha256, parsed.validRows.length + parsed.invalidRows.length],
      );

      for (const row of parsed.validRows) {
        const d = row.data;
        const depRes = await client.query<{ id: string; seats_remaining: number; status: string }>(
          'SELECT id, seats_remaining, status FROM departures WHERE id = $1 FOR UPDATE',
          [d.departure_id],
        );
        const dep = depRes.rows[0];
        if (!dep || dep.status === 'CANCELLED') {
          deadLetters.push({
            rowNumber: row.rowNumber,
            rawRow: d as unknown as Record<string, string>,
            errorReason: !dep ? 'Departure ID does not exist' : 'Departure is cancelled',
          });
          continue;
        }

        const existingBooking = await client.query<{ id: string }>(
          'SELECT id FROM bookings WHERE external_ref = $1',
          [d.external_ref],
        );
        if (existingBooking.rows[0]) {
          // Idempotent upsert on external_ref: no duplicate seat decrement
          importedCount += 1;
          continue;
        }

        if (dep.seats_remaining < d.seats) {
          deadLetters.push({
            rowNumber: row.rowNumber,
            rawRow: d as unknown as Record<string, string>,
            errorReason: `Insufficient seats (${dep.seats_remaining} left, requested ${d.seats})`,
          });
          continue;
        }

        let userId: string;
        const userRes = await client.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [d.guest_email]);
        if (userRes.rows[0]) {
          userId = userRes.rows[0].id;
        } else {
          userId = randomUUID();
          await client.query(
            `INSERT INTO users (id, email, password_hash, full_name, role)
             VALUES ($1, $2, 'legacy_walkin_no_login', $3, 'TOURIST')`,
            [userId, d.guest_email, d.guest_name],
          );
        }

        const bookingId = randomUUID();
        const upd = await client.query<{ seats_remaining: number }>(
          'UPDATE departures SET seats_remaining = seats_remaining - $1 WHERE id = $2 RETURNING seats_remaining',
          [d.seats, d.departure_id],
        );
        await client.query(
          `INSERT INTO bookings (id, departure_id, user_id, seats, total_inr, status, external_ref)
           VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', $6)`,
          [bookingId, d.departure_id, userId, d.seats, d.amount_inr, d.external_ref],
        );
        await client.query(
          `INSERT INTO payments (id, booking_id, amount_inr, method, status, idempotency_key)
           VALUES ($1, $2, $3, 'LEGACY_CASH', 'CAPTURED', $4)`,
          [randomUUID(), bookingId, d.amount_inr, `legacy-${d.external_ref}`],
        );
        await insertOutboxEvent(
          client,
          createEventEnvelope('seat.booked', 'legacy-sync', d.departure_id, {
            bookingId,
            departureId: d.departure_id,
            seatsReserved: d.seats,
            seatsRemaining: upd.rows[0].seats_remaining,
            source: 'LEGACY_CSV',
          }),
        );
        await this.redis.set(`seats:dep:${d.departure_id}`, String(upd.rows[0].seats_remaining));
        importedCount += 1;
      }

      for (const dl of deadLetters) {
        await client.query(
          `INSERT INTO legacy_dead_letters (id, import_file_id, row_number, raw_row, error_reason)
           VALUES ($1, $2, $3, $4::jsonb, $5)`,
          [randomUUID(), fileId, dl.rowNumber, JSON.stringify(dl.rawRow), dl.errorReason],
        );
      }

      await client.query(
        'UPDATE legacy_import_files SET rows_imported = $1, rows_failed = $2 WHERE id = $3',
        [importedCount, deadLetters.length, fileId],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }

    const cacheKeys = await this.redis.keys('cache:tours:*');
    if (cacheKeys.length > 0) await this.redis.del(...cacheKeys);

    return {
      filename,
      sha256: parsed.sha256,
      skippedDuplicate: false,
      imported: importedCount,
      deadLetters: deadLetters.length,
    };
  }

  async exportReconciledManifest(): Promise<string> {
    const { rows } = await this.pool.query<{
      id: string;
      external_ref: string | null;
      departure_id: string;
      status: string;
      seats: number;
      total_inr: number;
    }>('SELECT id, external_ref, departure_id, status, seats, total_inr FROM bookings ORDER BY created_at DESC LIMIT 200');
    const lines = [
      'booking_id,external_ref,departure_id,status,seats,total_inr',
      ...rows.map((r) => `${r.id},${r.external_ref ?? ''},${r.departure_id},${r.status},${r.seats},${r.total_inr}`),
    ];
    const csv = lines.join('\n') + '\n';
    mkdirSync(this.inboxDir, { recursive: true });
    writeFileSync(join(this.inboxDir, 'reconciled_manifest.csv'), csv, 'utf8');
    return csv;
  }

  /**
   * Prometheus exposition (text format). Values are DB-derived gauges so
   * they survive restarts and reflect legacy_import_files truth.
   * Metric contract: docs/walkthroughs/opencode-slice-1.md Addendum 4.
   */
  async metricsText(): Promise<string> {
    const files = await this.pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM legacy_import_files',
    );
    const rows = await this.pool.query<{ s: string }>(
      'SELECT COALESCE(sum(rows_imported),0)::bigint::text AS s FROM legacy_import_files',
    );
    const dead = await this.pool.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM legacy_dead_letters',
    );
    const num = (v: string | undefined): number => {
      const n = Number(v ?? '0');
      return Number.isFinite(n) ? n : 0;
    };
    return [
      '# HELP excursions_legacy_import_files Legacy CSV files registered (checksum registry size).',
      '# TYPE excursions_legacy_import_files gauge',
      `excursions_legacy_import_files ${num(files.rows[0]?.n)}`,
      '# HELP excursions_legacy_rows_imported Legacy rows successfully imported (cumulative).',
      '# TYPE excursions_legacy_rows_imported gauge',
      `excursions_legacy_rows_imported ${num(rows.rows[0]?.s)}`,
      '# HELP excursions_legacy_dead_letters Rows routed to legacy_dead_letters.',
      '# TYPE excursions_legacy_dead_letters gauge',
      `excursions_legacy_dead_letters ${num(dead.rows[0]?.n)}`,
      '# HELP excursions_service_up 1 when this scrape succeeded.',
      '# TYPE excursions_service_up gauge',
      'excursions_service_up 1',
      '',
    ].join('\n');
  }

  async getStatus() {
    const files = await this.pool.query('SELECT * FROM legacy_import_files ORDER BY imported_at DESC LIMIT 20');
    const deadLetters = await this.pool.query(
      `SELECT d.*, f.filename FROM legacy_dead_letters d
       JOIN legacy_import_files f ON f.id = d.import_file_id
       ORDER BY d.created_at DESC LIMIT 50`,
    );
    return { files: files.rows, deadLetters: deadLetters.rows };
  }
}
