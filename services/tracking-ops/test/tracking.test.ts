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

describe('V2 F8: offline check-in sync (Ed25519)', () => {
  it('accepts valid sig, duplicates replay, rejects tampered sig', async () => {
    const { generateKeyPairSync, sign } = await import('node:crypto');
    const { ed25519KeyId } = await import('@excursions/observability');
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    const kid = ed25519KeyId(pubPem);
    const expiresAt = new Date(Date.now() + 3600_000);
    const expSec = Math.floor(expiresAt.getTime() / 1000);
    const msg = `t1.d1.${expSec}.n1.${kid}`;
    const sig = sign(null, Buffer.from(msg), privateKey).toString('base64url');
    const good = { ticketId: 't1', departureId: 'd1', checkedInAt: new Date().toISOString(), kid, signature: sig };
    const badSig = sign(null, Buffer.from('other-message'), privateKey).toString('base64url');

    const svc = Object.create(TrackingOpsService.prototype) as any;
    svc.ed25519PublicKeyPem = pubPem;
    svc.qrKeyId = kid;
    svc.qrSecret = 'unused-in-sync-test';
    let ticketStatus = 'ACTIVE';
    const txClient = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("UPDATE tickets SET status = 'USED'")) {
          return { rows: [], rowCount: ticketStatus === 'ACTIVE' ? 1 : 0 };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM tickets tk')) {
          return {
            rows: [{
              id: 't1', departure_id: 'd1', nonce: 'n1', status: ticketStatus,
              expires_at: expiresAt, booking_id: 'b1', dep_status: 'SCHEDULED',
            }],
          };
        }
        if (sql.includes('FROM guides')) return { rows: [{ id: 'g1' }] };
        return { rows: [] };
      }),
      connect: vi.fn(async () => txClient),
    };

    const r1 = await svc.syncOfflineCheckins({ deviceId: 'dev1', userId: 'u1', role: 'GUIDE', entries: [good] });
    expect(r1.results[0].outcome).toBe('ACCEPTED');
    ticketStatus = 'USED';
    const r2 = await svc.syncOfflineCheckins({ deviceId: 'dev1', userId: 'u1', role: 'GUIDE', entries: [good] });
    expect(r2.results[0].outcome).toBe('DUPLICATE');
    const r3 = await svc.syncOfflineCheckins({ deviceId: 'dev1', userId: 'u1', role: 'GUIDE', entries: [{ ...good, signature: badSig }] });
    expect(r3.results[0].outcome).toBe('INVALID_SIGNATURE');
  });
});
