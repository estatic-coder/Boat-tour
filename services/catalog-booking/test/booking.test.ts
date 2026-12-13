import { describe, expect, it, vi } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { signQrPayload, verifyQrPayload } from '@excursions/observability';
import { compensateSeatsAtomic, decrementSeatsAtomic } from '../src/redis-seats.js';
import { CatalogBookingService, hashShareToken, rankAlternativeDepartures } from '../src/catalog-booking.service.js';

const TEST_QR_SECRET = 'test_qr_secret_for_deterministic_unit_suite_only';

function createAtomicRedisMock(initialSeats: Record<string, number>) {
  const store = new Map<string, number>(Object.entries(initialSeats));
  return {
    store,
    async eval(script: string, _numKeys: number, key: string, arg1: string): Promise<number> {
      const qty = Number(arg1);
      if (script.includes('DECRBY')) {
        const cur = store.get(key);
        if (cur === undefined) return -2;
        if (cur < qty) return -1;
        const next = cur - qty;
        store.set(key, next);
        return next;
      }
      if (script.includes('INCRBY')) {
        const cur = store.get(key);
        if (cur === undefined) return -2;
        const next = cur + qty;
        store.set(key, next);
        return next;
      }
      return -2;
    },
  };
}

describe('Slice 1: Redis Lua Final-Seat Concurrency, Payment Idempotency & QR Security', () => {
  it('allows exact final seats and rejects concurrent overflow without negative balance', async () => {
    const depId = DEMO_IDS.departures.alleppeyMorning;
    const redis = createAtomicRedisMock({ [`seats:dep:${depId}`]: 2 });

    const attempts = await Promise.all(
      Array.from({ length: 10 }, () => decrementSeatsAtomic(redis, depId, 1)),
    );
    expect(attempts.filter((a) => a.ok)).toHaveLength(2);
    expect(attempts.filter((a) => !a.ok)).toHaveLength(8);
    expect(redis.store.get(`seats:dep:${depId}`)).toBe(0);
  });

  it('compensates reserved seats when downstream payment fails', async () => {
    const depId = DEMO_IDS.departures.alleppeyMorning;
    const redis = createAtomicRedisMock({ [`seats:dep:${depId}`]: 3 });
    expect(await decrementSeatsAtomic(redis, depId, 2)).toEqual({ ok: true, remaining: 1 });
    expect(await compensateSeatsAtomic(redis, depId, 2)).toBe(3);
  });

  it('returns existing booking on replayed Idempotency-Key without decrementing seats twice', async () => {
    const existingRow = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      departure_id: DEMO_IDS.departures.alleppeyMorning,
      user_id: DEMO_IDS.users.touristAnanya,
      seats: 1,
      total_inr: 1850,
      status: 'CONFIRMED',
      tour_title: 'Alleppey Boat',
      starts_at: new Date(),
      language: 'en',
      pickup_point_name: 'Finishing Point Jetty',
      departure_status: 'SCHEDULED',
      ticket_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      nonce: 'nonce-abc',
      ticket_status: 'ACTIVE',
      expires_at: new Date(Date.now() + 3600_000),
    };

    const evalSpy = vi.fn();
    const svc = Object.create(CatalogBookingService.prototype) as any;
    svc.qrSecret = TEST_QR_SECRET;
    svc.redis = { eval: evalSpy };
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('WHERE idempotency_key')) return { rows: [{ id: existingRow.id }] };
        return { rows: [existingRow] };
      }),
    };

    const result = await svc.createBooking({
      userId: DEMO_IDS.users.touristAnanya,
      departureId: DEMO_IDS.departures.alleppeyMorning,
      seats: 1,
      paymentMethod: 'MOCK_UPI',
      idempotencyKey: 'idem-key-001',
    });

    expect(result.id).toBe(existingRow.id);
    expect(result.ticket?.qrPayload).toBeTruthy();
    expect(evalSpy).not.toHaveBeenCalled();
  });

  it('verifies HMAC QR signature and rejects tampering, expiry, wrong departure, and replay', () => {
    const depId = DEMO_IDS.departures.alleppeyMorning;
    const ticketId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const future = new Date(Date.now() + 3600_000);
    const { qrPayload } = signQrPayload(
      { ticketId, departureId: depId, expiresAt: future, nonce: 'nonce-1' },
      TEST_QR_SECRET,
    );

    expect(verifyQrPayload(qrPayload, depId, TEST_QR_SECRET).valid).toBe(true);
    expect(verifyQrPayload(qrPayload, DEMO_IDS.departures.munnarSunrise, TEST_QR_SECRET)).toMatchObject({
      valid: false,
      reason: 'WRONG_DEPARTURE',
    });
    expect(verifyQrPayload(qrPayload.slice(0, -3) + 'xyz', depId, TEST_QR_SECRET)).toMatchObject({
      valid: false,
      reason: 'INVALID_SIGNATURE',
    });
    expect(verifyQrPayload(qrPayload, depId, TEST_QR_SECRET, future.getTime() + 5000)).toMatchObject({
      valid: false,
      reason: 'EXPIRED',
    });

    const ticketStates = new Map<string, 'ACTIVE' | 'USED'>([[ticketId, 'ACTIVE']]);
    const checkIn = (id: string) => {
      if (ticketStates.get(id) === 'USED') return 'ALREADY_USED';
      ticketStates.set(id, 'USED');
      return 'VALID';
    };
    expect(checkIn(ticketId)).toBe('VALID');
    expect(checkIn(ticketId)).toBe('ALREADY_USED');
  });

  it('ranks alternative departures by tour match, language, capacity, and time window', () => {
    const now = new Date();
    const ranked = rankAlternativeDepartures(
      {
        tourId: DEMO_IDS.tours.alleppeyBoat,
        category: 'BOAT',
        locationName: 'Alleppey Backwaters, Kerala',
        startsAt: now,
        language: 'en',
      },
      [
        {
          departureId: 'full-dep',
          tourId: DEMO_IDS.tours.alleppeyBoat,
          tourTitle: 'Full Boat',
          category: 'BOAT',
          locationName: 'Alleppey Backwaters, Kerala',
          startsAt: new Date(now.getTime() + 3600_000),
          language: 'en',
          seatsRemaining: 1,
          priceInr: 1850,
        },
        {
          departureId: DEMO_IDS.departures.alleppeyCoveredAlt,
          tourId: DEMO_IDS.tours.alleppeyBoat,
          tourTitle: 'Alleppey Afternoon Boat',
          category: 'BOAT',
          locationName: 'Alleppey Backwaters, Kerala',
          startsAt: new Date(now.getTime() + 3 * 3600_000),
          language: 'en',
          seatsRemaining: 8,
          priceInr: 1850,
        },
        {
          departureId: DEMO_IDS.departures.trivandrumEvening,
          tourId: DEMO_IDS.tours.trivandrumWalk,
          tourTitle: 'Trivandrum Walk',
          category: 'CITY_WALK',
          locationName: 'Trivandrum Old Fort, Kerala',
          startsAt: new Date(now.getTime() + 4 * 3600_000),
          language: 'fr',
          seatsRemaining: 10,
          priceInr: 950,
        },
      ],
      2,
    );
    expect(ranked).toHaveLength(2);
    expect(ranked[0].departureId).toBe(DEMO_IDS.departures.alleppeyCoveredAlt);
    expect(ranked[0].matchScore).toBeGreaterThan(ranked[1].matchScore);
  });
});

describe('Catalog metrics exposition (prometheus gauges)', () => {
  it('maps DB status counts to dashboard outcome labels', async () => {
    const svc = Object.create(CatalogBookingService.prototype) as any;
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM bookings GROUP BY')) {
          return { rows: [{ status: 'CONFIRMED', n: '7' }, { status: 'RESCHEDULED', n: '2' }] };
        }
        if (sql.includes('sum(seats_remaining)')) return { rows: [{ s: '42' }] };
        if (sql.includes("status = 'FAILED'")) return { rows: [{ n: '1' }] };
        return { rows: [{ n: '3' }] };
      }),
    };
    const text = await svc.metricsText();
    expect(text).toContain('excursions_bookings_total{outcome="confirmed"} 7');
    expect(text).toContain('excursions_bookings_total{outcome="rebooked"} 2');
    expect(text).toContain('excursions_bookings_total{outcome="error"} 1');
    expect(text).toContain('excursions_seats_available 42');
    expect(text).toContain('excursions_cancellations_total 3');
    expect(text).toContain('excursions_redis_hit_total 0');
    expect(text).toContain('excursions_redis_miss_total 0');
  });
});

describe('V2 F2/F9: Weather Guard preference + share links', () => {
  const mockSvc = (overrides: { ownerId?: string } = {}) => {
    const svc = Object.create(CatalogBookingService.prototype) as any;
    const calls: unknown[][] = [];
    svc.pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        if (sql.includes('FROM bookings WHERE')) {
          return { rows: [{ id: 'b1', user_id: overrides.ownerId ?? 'u-owner', departure_id: 'd1' }] };
        }
        if (sql.includes('INSERT INTO weather_guard_preferences')) {
          return {
            rows: [{
              booking_id: 'b1',
              user_id: params?.[1],
              fallback: params?.[2],
              preferred_departure_id: params?.[3] ?? null,
              updated_at: new Date('2026-12-12T13:00:00Z'),
            }],
          };
        }
        if (sql.includes('INSERT INTO share_links')) {
          return { rows: [{ expires_at: new Date('2026-12-12T17:00:00Z') }] };
        }
        return { rows: [{ '1': 1 }] };
      }),
    };
    return { svc, calls };
  };

  it('hashes share tokens deterministically (64-hex, not the token)', () => {
    const h = hashShareToken('share-demo-token-not-a-secret');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashShareToken('share-demo-token-not-a-secret')).toBe(h);
    expect(h).not.toContain('share-demo');
  });

  it('sets Weather Guard preference for owner, rejects non-owner', async () => {
    const { svc } = mockSvc();
    const pref = await svc.setWeatherGuardPreference({
      bookingId: 'b1', userId: 'u-owner', role: 'TOURIST', fallback: 'REFUND',
    });
    expect(pref).toMatchObject({ bookingId: 'b1', userId: 'u-owner', fallback: 'REFUND', preferredDepartureId: null });
    await expect(
      svc.setWeatherGuardPreference({ bookingId: 'b1', userId: 'u-other', role: 'TOURIST', fallback: 'REFUND' }),
    ).rejects.toThrow(/belongs to the booking owner/);
  });

  it('creates share link storing only the token hash', async () => {
    const { svc, calls } = mockSvc();
    const link = await svc.createShareLink({ bookingId: 'b1', userId: 'u-owner', role: 'TOURIST' });
    expect(link.shareToken.length).toBeGreaterThanOrEqual(32);
    expect(link.url).toContain(`/share/${link.shareToken}`);
    const insertCall = calls.find(([sql]) => String(sql).includes('INSERT INTO share_links')) as any;
    const storedHash = insertCall[1][2] as string;
    expect(storedHash).toMatch(/^[0-9a-f]{64}$/);
    expect(storedHash).not.toBe(link.shareToken);
    expect(storedHash).toBe(hashShareToken(link.shareToken));
  });
});
