import type { Redis } from 'ioredis';

// Caller holds the Postgres departure row lock while warming and reserving.
export const reserveLua = `
local qty = tonumber(ARGV[1])
local available = tonumber(redis.call('GET', KEYS[1]))
if not available or not qty or qty < 1 or qty ~= math.floor(qty) or available < qty then return -1 end
return redis.call('DECRBY', KEYS[1], qty)
`;

export class Seats {
  constructor(private readonly redis: Redis) {}
  async reserve(id: string, qty: number, remaining: number) {
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 8) throw new Error('INVALID_QUANTITY');
    const key = 'seats:' + id;
    await this.redis.set(key, remaining, 'NX');
    return Number(await this.redis.eval(reserveLua, 1, key, qty));
  }
  async sync(id: string, remaining: number) {
    await this.redis.set('seats:' + id, remaining);
  }
  async clearDays(days: string[]) {
    if (days.length) await this.redis.del(...days.map((day) => 'departures:' + day));
  }
  async invalidate(...ids: string[]) {
    await this.redis.del(...ids.map((id) => 'seats:' + id));
  }
  async release(id: string, qty: number) {
    // If evicted, the next reservation warms from committed Postgres state.
    await this.redis.eval(
      "if redis.call('EXISTS',KEYS[1]) == 1 then return redis.call('INCRBY',KEYS[1],ARGV[1]) end",
      1,
      'seats:' + id,
      qty,
    );
  }
}

// Hold the departure locks across this entire operation. The callback resolves
// only after commit. An unknown commit outcome must invalidate the cache.
export class CommitUnknown extends Error {}
export class SoldOut extends Error {}
export interface Allocation {
  id: string;
  qty: number;
  remaining: number;
}

export async function withReservation<T>(
  seats: Seats,
  target: Allocation,
  commit: () => Promise<T>,
  recordFailure: (error: unknown) => Promise<void>,
  previousId?: string,
) {
  const { id, qty, remaining } = target;
  if (id === previousId) throw new Error('SAME_DEPARTURE');
  if ((await seats.reserve(id, qty, remaining)) < 0) throw new SoldOut();
  let result: T;
  try {
    result = await commit();
  } catch (error) {
    try {
      if (error instanceof CommitUnknown) {
        await seats.invalidate(id, ...(previousId ? [previousId] : []));
      } else {
        await seats.release(id, qty);
      }
    } finally {
      await recordFailure(error);
    }
    throw error;
  }
  // No rollback of committed bookings if the old counter cannot be updated.
  if (previousId) await seats.release(previousId, qty);
  return result;
}
