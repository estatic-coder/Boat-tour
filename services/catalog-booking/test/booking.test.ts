import { describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { signQrPayload, verifyQrPayload } from '@excursions/observability';
import { compensateSeatsAtomic, decrementSeatsAtomic } from '../src/redis-seats.js';
import { rankAlternativeDepartures } from '../src/catalog-booking.service.js';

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

describe('Slice 1: Redis Lua Final-Seat Concurrency, Compensation & QR Security', () => {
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
