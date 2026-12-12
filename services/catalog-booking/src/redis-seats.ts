import type { Redis } from 'ioredis';

export const SEAT_DECREMENT_LUA = `
local key = KEYS[1]
local qty = tonumber(ARGV[1])
local current = tonumber(redis.call('GET', key) or '-1')
if current < 0 then
  return -2
end
if current < qty then
  return -1
end
local nextVal = redis.call('DECRBY', key, qty)
return nextVal
`;

export const SEAT_COMPENSATE_LUA = `
local key = KEYS[1]
local qty = tonumber(ARGV[1])
if redis.call('EXISTS', key) == 0 then
  return -2
end
return redis.call('INCRBY', key, qty)
`;

export function seatKey(departureId: string): string {
  return `seats:dep:${departureId}`;
}

export async function decrementSeatsAtomic(
  redis: Pick<Redis, 'eval'>,
  departureId: string,
  seats: number,
): Promise<{ ok: true; remaining: number } | { ok: false; code: 'NOT_INITIALIZED' | 'INSUFFICIENT_SEATS' }> {
  const res = Number(await redis.eval(SEAT_DECREMENT_LUA, 1, seatKey(departureId), String(seats)));
  if (res === -2) return { ok: false, code: 'NOT_INITIALIZED' };
  if (res === -1) return { ok: false, code: 'INSUFFICIENT_SEATS' };
  return { ok: true, remaining: res };
}

export async function compensateSeatsAtomic(
  redis: Pick<Redis, 'eval'>,
  departureId: string,
  seats: number,
): Promise<number> {
  return Number(await redis.eval(SEAT_COMPENSATE_LUA, 1, seatKey(departureId), String(seats)));
}
