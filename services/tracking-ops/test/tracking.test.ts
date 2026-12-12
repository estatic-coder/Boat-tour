import { describe, expect, it, vi } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { signQrPayload } from '@excursions/observability';
import { TrackingOpsService } from '../src/tracking-ops.service.js';

const TEST_QR_SECRET = 'test_qr_secret_for_deterministic_unit_suite_only';

describe('Slice 4: Guide QR Check-In Replay Protection & 30-Min Missing-Guide Alert', () => {
  it('enforces single-use QR check-in across VALID, ALREADY_USED, CANCELLED_DEPARTURE, and invalid payloads', async () => {
    const depId = DEMO_IDS.departures.alleppeyMorning;
    const ticketId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const nonce = 'nonce-track-1';
    const { qrPayload } = signQrPayload(
      { ticketId, departureId: depId, expiresAt: new Date(Date.now() + 3600_000), nonce },
      TEST_QR_SECRET,
    );

    let ticketStatus = 'ACTIVE';
    let depStatus = 'SCHEDULED';

    const svc = Object.create(TrackingOpsService.prototype) as any;
    svc.qrSecret = TEST_QR_SECRET;
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM guides')) return { rows: [{ id: DEMO_IDS.guides.arjun }] };
        return { rows: [] };
      }),
      connect: vi.fn(async () => ({
        release: vi.fn(),
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM tickets tk')) {
            return {
              rows: [{ id: ticketId, booking_id: 'b-1', departure_id: depId, status: ticketStatus, seats: 2, dep_status: depStatus }],
            };
          }
          if (sql.includes("UPDATE tickets SET status = 'USED'")) {
            ticketStatus = 'USED';
          }
          return { rows: [] };
        }),
      })),
    };

    const first = await svc.verifyCheckin({ departureId: depId, qrPayload, actorUserId: DEMO_IDS.users.guideArjun });
    expect(first.result).toBe('VALID');
    expect(first.seats).toBe(2);

    const replay = await svc.verifyCheckin({ departureId: depId, qrPayload, actorUserId: DEMO_IDS.users.guideArjun });
    expect(replay.result).toBe('ALREADY_USED');

    depStatus = 'CANCELLED';
    const cancelled = await svc.verifyCheckin({ departureId: depId, qrPayload, actorUserId: DEMO_IDS.users.guideArjun });
    expect(cancelled.result).toBe('CANCELLED_DEPARTURE');

    const tampered = await svc.verifyCheckin({
      departureId: depId,
      qrPayload: qrPayload.slice(0, -4) + '0000',
      actorUserId: DEMO_IDS.users.guideArjun,
    });
    expect(tampered.result).toBe('INVALID_SIGNATURE');
  });

  it('triggers MISSING_GUIDE_30M alert and audit log when accelerated demo clock enters 30-min window', async () => {
    let offset = 0;
    const insertedSql: string[] = [];
    const svc = Object.create(TrackingOpsService.prototype) as any;
    svc.redis = {
      incrby: vi.fn(async (_k: string, mins: number) => {
        offset += mins;
        return offset;
      }),
      get: vi.fn(async () => String(offset)),
    };
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        insertedSql.push(sql);
        if (sql.includes('FROM departures d')) {
          return {
            rows: [
              {
                id: DEMO_IDS.departures.trivandrumMissingGuide,
                title: 'Trivandrum Heritage Fort Walk',
                starts_at: new Date(Date.now() + 20 * 60 * 1000),
              },
            ],
          };
        }
        return { rows: [] };
      }),
      connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })),
    };

    const res = await svc.advanceDemoClockAndScan(25);
    expect(res.demoClockOffsetMins).toBe(25);
    expect(res.triggeredAlerts).toHaveLength(1);
    expect(insertedSql.some((s) => s.includes("INSERT INTO admin_alerts") && s.includes('MISSING_GUIDE_30M'))).toBe(true);
    expect(insertedSql.some((s) => s.includes("INSERT INTO audit_logs"))).toBe(true);
  });
});

describe('Tracking metrics exposition (prometheus gauges)', () => {
  it('exposes GPS/check-in/alert gauges from Mongo+PG counts', async () => {
    const svc = Object.create(TrackingOpsService.prototype) as any;
    svc.mongoDb = { collection: () => ({ countDocuments: async () => 99 }) };
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("outcome = 'VALID'")) return { rows: [{ n: '5' }] };
        return { rows: [{ n: '1' }] };
      }),
    };
    const text = await svc.metricsText();
    expect(text).toContain('excursions_gps_updates_total 99');
    expect(text).toContain('excursions_guide_checkins_total 5');
    expect(text).toContain('excursions_missing_guide_alerts_total 1');
  });
});
