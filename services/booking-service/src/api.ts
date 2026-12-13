import { Put } from '@nestjs/common';
import { Bookings } from './bookings.js';
import { SoldOut } from './seats.js';
import { Body, Controller, Get, Headers, HttpCode, HttpException, Param, Post, Query } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { TicketService, type Actor } from './checkin.js';

const id = z.string().uuid();
const selection = z.object({ departureId: id.optional() }).strict();
const verification = selection.extend({ qrPayload: z.string().max(1024) });
function fail(code: string, status: number): never {
  throw new HttpException({ error: { code, message: code.replaceAll('_', ' ').toLowerCase() } }, status);
}

export function authenticate(header: string | undefined, secret: string, ticketOnly = true): Actor {
  if (!header?.startsWith('Bearer ')) fail('UNAUTHORIZED', 401);
  let claims;
  try {
    claims = z
      .object({ sub: id, role: z.enum(['guide', 'tourist', 'admin']), exp: z.number().int() })
      .parse(jwt.verify(header.slice(7), secret, { algorithms: ['HS256'] }));
  } catch {
    fail('UNAUTHORIZED', 401);
  }
  if (ticketOnly && claims.role === 'tourist') fail('FORBIDDEN', 403);
  return { id: claims.sub, role: claims.role };
}

export function publicResult<T extends { outcome: string }>(result: T) {
  const outcome =
    result.outcome === 'ALREADY_CHECKED_IN'
      ? 'ALREADY_USED'
      : result.outcome === 'INVALID'
        ? 'INVALID_SIGNATURE'
        : result.outcome;
  return { ...result, outcome };
}

async function request<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    if (error instanceof z.ZodError) fail('INVALID_REQUEST', 400);
    if (error instanceof Error) {
      if (error.message === 'FORBIDDEN') fail('FORBIDDEN', 403);
      if (error.message === 'CONFIRMATION_REQUIRED') fail(error.message, 400);
      if (error instanceof SoldOut) fail('SOLD_OUT', 409);
      if (error.message === 'TICKET_UNAVAILABLE') fail('TICKET_UNAVAILABLE', 404);
      if (error.message === 'BOOKING_UNAVAILABLE') fail('BOOKING_UNAVAILABLE', 404);
      if (
        [
          'PAYMENT_FAILED',
          'IDEMPOTENCY_CONFLICT',
          'SAME_DEPARTURE',
          'DEPARTURE_UNAVAILABLE',
          'NOT_CANCELLED',
          'GUIDE_REQUIRED',
          'NOT_CONFIRMED',
          'EXPIRED',
        ].includes(error.message)
      )
        fail(error.message, 409);
    }
    fail('SERVICE_UNAVAILABLE', 503);
  }
}

@Controller()
export class Api {
  constructor(
    private tickets: TicketService,
    private bookings: Bookings,
  ) {}
  @Get('api/v1/bookings')
  list(@Headers('authorization') auth: string, @Query() query: unknown) {
    return request(() => this.bookings.list(authenticate(auth, process.env.JWT_SECRET!, false), query));
  }
  @Get('api/v1/bookings/:bookingId')
  detail(@Headers('authorization') auth: string, @Param('bookingId') bookingId: string) {
    return request(() => this.bookings.detail(authenticate(auth, process.env.JWT_SECRET!, false), bookingId));
  }
  @Get('api/v1/tickets/:ticketId')
  ticket(@Headers('authorization') auth: string, @Param('ticketId') ticketId: string) {
    return request(() => this.bookings.ticket(authenticate(auth, process.env.JWT_SECRET!, false), ticketId));
  }
  @Post('api/v1/bookings/:bookingId/weather-guard')
  @HttpCode(200)
  guard(@Headers('authorization') auth: string, @Param('bookingId') bookingId: string, @Body() input: unknown) {
    return request(() => this.bookings.guard(authenticate(auth, process.env.JWT_SECRET!, false), bookingId, input));
  }
  @Put('api/v1/bookings/:bookingId/weather-guard')
  updateGuard(@Headers('authorization') auth: string, @Param('bookingId') bookingId: string, @Body() input: unknown) {
    return this.guard(auth, bookingId, input);
  }
  private mutate(auth: string, key: string, body: unknown, command: object) {
    return request(async () => {
      const actor = authenticate(auth, process.env.JWT_SECRET!, false);
      const data = z.record(z.unknown()).parse(body);
      if ('kind' in data || 'bookingId' in data) fail('INVALID_REQUEST', 400);
      return this.bookings.mutate(actor, key, { ...data, ...command });
    });
  }
  @Post('api/v1/bookings')
  create(@Headers('authorization') auth: string, @Headers('idempotency-key') key: string, @Body() body: unknown) {
    return this.mutate(auth, key, body, { kind: 'create' });
  }
  @Post('api/v1/bookings/:bookingId/reschedule')
  @HttpCode(200)
  move(
    @Headers('authorization') auth: string,
    @Headers('idempotency-key') key: string,
    @Param('bookingId') bookingId: string,
    @Body() body: unknown,
  ) {
    return this.mutate(auth, key, body, { kind: 'move', bookingId });
  }
  @Post('api/v1/bookings/:bookingId/refund')
  @HttpCode(200)
  refund(
    @Headers('authorization') auth: string,
    @Headers('idempotency-key') key: string,
    @Param('bookingId') bookingId: string,
    @Body() body: unknown,
  ) {
    return this.mutate(auth, key, body ?? {}, { kind: 'refund', bookingId });
  }
  @Get('health') health() {
    return { status: 'ok' };
  }
  @Post('api/v1/tickets/verify')
  @HttpCode(200)
  verify(@Headers('authorization') header: string, @Body() body: unknown) {
    return request(async () => {
      const actor = authenticate(header, process.env.JWT_SECRET!);
      const data = verification.parse(body);
      return publicResult(await this.tickets.verify(actor, data.qrPayload, data.departureId));
    });
  }
  @Post('api/v1/tickets/:ticketId/check-in')
  @HttpCode(200)
  checkIn(@Headers('authorization') header: string, @Param('ticketId') ticketId: string, @Body() body: unknown) {
    return request(async () => {
      const actor = authenticate(header, process.env.JWT_SECRET!);
      const result = publicResult(
        await this.tickets.checkIn(actor, id.parse(ticketId), selection.parse(body ?? {}).departureId),
      );
      if (!result.valid) fail(result.outcome, 409);
      return result;
    });
  }
}
