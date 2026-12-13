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

describe('V2.1 F11 LIVE provider path (allowlist-gated)', () => {
  it('dials allowlisted numbers via provider and blocks others without dialling', async () => {
    const saved = {
      live: process.env.VOICE_LIVE_ENABLED,
      url: process.env.VOICE_PROVIDER_URL,
      allow: process.env.VOICE_TEST_ALLOWLIST,
      nodeEnv: process.env.NODE_ENV,
      fetch: globalThis.fetch,
    };
    process.env.VOICE_LIVE_ENABLED = 'true';
    process.env.VOICE_PROVIDER_URL = 'http://provider.test/call';
    process.env.VOICE_TEST_ALLOWLIST = '+910000010001';
    process.env.NODE_ENV = 'development';
    const fetchCalls: unknown[] = [];
    globalThis.fetch = vi.fn(async (url: unknown, init?: unknown) => {
      fetchCalls.push([url, init]);
      return new Response(JSON.stringify({ callId: 'live-42', status: 'ANSWERED', response: 'COMING' }), { status: 200 });
    }) as any;
    try {
      const svc = Object.create(TrackingOpsService.prototype) as any;
      const inserts: string[] = [];
      const insertParams: unknown[][] = [];
      svc.pool = {
        query: vi.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('INSERT INTO voice_calls')) {
            inserts.push(sql);
            insertParams.push(params ?? []);
            return { rows: [] };
          }
          if (sql.includes('INSERT INTO voice_campaigns')) return { rows: [] };
          if (sql.includes('FROM routes r')) {
            return {
              rows: [{
                route_id: 'route1',
                geojson: { type: 'LineString', coordinates: [[76.3, 9.49], [76.4, 9.56]] },
                total_distance_m: 12000,
              }],
            };
          }
          if (sql.includes('FROM route_stops')) {
            return { rows: [{ id: 'stop1', label: 'Dock', kind: 'DOCK', lat: 9.56, lng: 76.4, distance_along_m: 12000 }] };
          }
          if (sql.includes('FROM voice_campaigns WHERE')) return { rows: [] };
          if (sql.includes('SELECT starts_at FROM departures')) {
            return { rows: [{ starts_at: new Date('2026-12-13T10:00:00Z') }] };
          }
          if (sql.includes('FROM bookings b WHERE')) {
            return {
              rows: [
                { id: 'b-ok', user_id: 'u1', seats: 1, phone_e164_encrypted: 'DEMO:+910000010001', voice_call_consent: true, preferred_language: 'en' },
                { id: 'b-no', user_id: 'u2', seats: 1, phone_e164_encrypted: 'DEMO:+910000099999', voice_call_consent: true, preferred_language: 'en' },
              ],
            };
          }
          if (sql.includes('FROM user_voice_preferences')) return { rows: [] };
          if (sql.includes('date_trunc')) return { rows: [{ n: '0' }] };
          return { rows: [] };
        }),
        connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })),
      };
      const res = await svc.startArrivalCampaign('dep1', 'stop1', 'MANUAL');
      expect(res.providerMode).toBe('LIVE');
      expect(res.created).toBe(true);
      expect(fetchCalls).toHaveLength(1);
      const okInsert = insertParams.find((p) => p[2] === 'b-ok') as any[];
      expect(okInsert[5]).toBe('ANSWERED');
      expect(okInsert[8]).toBe('live-42');
      expect(inserts.some((s) => s.includes('not in test allowlist'))).toBe(true);
    } finally {
      if (saved.live === undefined) delete process.env.VOICE_LIVE_ENABLED; else process.env.VOICE_LIVE_ENABLED = saved.live;
      if (saved.url === undefined) delete process.env.VOICE_PROVIDER_URL; else process.env.VOICE_PROVIDER_URL = saved.url;
      if (saved.allow === undefined) delete process.env.VOICE_TEST_ALLOWLIST; else process.env.VOICE_TEST_ALLOWLIST = saved.allow;
      if (saved.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.nodeEnv;
      globalThis.fetch = saved.fetch;
    }
  });

  it('starts idempotent weather cancellation mass call under unclear weather (targets cancelled & confirmed guests)', async () => {
    const svc = new TrackingOpsService();
    const campaignInserts: unknown[][] = [];
    const callInserts: unknown[][] = [];
    let existingCampaign: any = null;
    (svc as any).pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM voice_campaigns')) {
          return { rows: existingCampaign ? [existingCampaign] : [] };
        }
        if (sql.includes('INSERT INTO voice_campaigns')) {
          campaignInserts.push(params ?? []);
          existingCampaign = { id: params?.[0], provider_mode: 'MOCK', status: 'IN_PROGRESS' };
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO voice_calls')) {
          callInserts.push(params ?? []);
          return { rows: [] };
        }
        if (sql.includes('FROM routes r')) {
          return {
            rows: [{
              route_id: 'route1',
              geojson: { type: 'LineString', coordinates: [[76.3, 9.49], [76.4, 9.56]] },
              total_distance_m: 12000,
            }],
          };
        }
        if (sql.includes('FROM route_stops')) {
          return { rows: [{ id: 'stop1', label: 'Punnamada Jetty', kind: 'PICKUP', lat: 9.49, lng: 76.3, distance_along_m: 0 }] };
        }
        if (sql.includes('SELECT starts_at FROM departures')) {
          return { rows: [{ starts_at: new Date('2026-12-13T10:00:00Z') }] };
        }
        if (sql.includes('FROM bookings b WHERE')) {
          return {
            rows: [
              { id: 'b-wx-1', user_id: 'u1', seats: 2, phone_e164_encrypted: 'DEMO:+919876541234', voice_call_consent: true, preferred_language: 'en' },
              { id: 'b-wx-2', user_id: 'u2', seats: 1, phone_e164_encrypted: null, voice_call_consent: false, preferred_language: 'ml' },
            ],
          };
        }
        return { rows: [] };
      }),
      connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })),
    };

    const first = await svc.startWeatherCancellationCampaign('dep-1', 'Unclear storm cloudbank');
    expect(first.created).toBe(true);
    expect(first.providerMode).toBe('MOCK');
    expect(campaignInserts[0]?.[3]).toBe('WEATHER_UNCLEAR');
    expect(campaignInserts[0]?.[5]).toBe('WEATHER_CANCELLATION');
    expect(callInserts).toHaveLength(2);
    expect(callInserts.some((c) => c[5] === 'SKIPPED_NO_CONSENT')).toBe(true);

    const dup = await svc.startWeatherCancellationCampaign('dep-1', 'Unclear storm cloudbank');
    expect(dup.created).toBe(false);
    expect(dup.status).toBe('ALREADY_RUNNING');
  });
});
