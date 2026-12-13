import { HttpException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
export const uuid = z.string().uuid();
export const claims = z.object({ role: z.enum(['admin', 'tourist', 'guide']), sub: uuid, exp: z.number().int() });
export type Actor = z.infer<typeof claims>;
export function fail(code: string, status = 400): never {
  throw new HttpException({ error: { code, message: code.toLowerCase().replaceAll('_', ' ') } }, status);
}
export function authenticate(header: string | undefined, secret: string) {
  if (!header?.startsWith('Bearer ')) fail('UNAUTHORIZED', 401);
  try {
    return claims.parse(jwt.verify(header.slice(7), secret, { algorithms: ['HS256'] }));
  } catch {
    fail('UNAUTHORIZED', 401);
  }
}
export function authorize(path: string, method: string, role: Actor['role'], demo: boolean) {
  if (path.startsWith('demo/') && !demo) fail('NOT_FOUND', 404);
  if (/^(admin|demo)\//.test(path) || path === 'decisions/verify-chain') {
    if (role !== 'admin') fail('FORBIDDEN', 403);
  }
  if (/^(guide\/|tickets\/(verify|public-key)$|tickets\/[^/]+\/check-in$)/.test(path) && role === 'tourist')
    fail('FORBIDDEN', 403);
  if ((path.startsWith('waitlist') || (method !== 'GET' && path.startsWith('bookings'))) && role !== 'tourist')
    fail('FORBIDDEN', 403);
  if (role === 'guide' && path.startsWith('bookings')) fail('FORBIDDEN', 403);
}
export function server(path: string) {
  if (path.endsWith('/health') || /^(admin\/weather|demo\/inject-weather|decisions\/|concierge\/)/.test(path))
    return 'WEATHER_URL';
  if (/^(tours|departures)(\/|$)/.test(path)) return 'TOUR_URL';
  if (path.startsWith('notifications')) return 'NOTIFICATION_URL';
  return 'BOOKING_URL';
}
