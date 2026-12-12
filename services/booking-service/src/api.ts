import { Body, Controller, Get, Headers, HttpCode, HttpException, Param, Post } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { TicketService, type Actor } from './checkin.js';

const id = z.string().uuid();
const selection = z.object({ departureId: id.optional() }).strict();
const verification = selection.extend({ qrPayload: z.string().max(1024) });
function fail(code: string, status: number): never {
  throw new HttpException({ error: { code, message: code.replaceAll('_', ' ').toLowerCase() } }, status);
}

export function authenticate(header: string | undefined, secret: string): Actor {
  if (!header?.startsWith('Bearer ')) fail('UNAUTHORIZED', 401);
  let claims;
  try {
    claims = z
      .object({ sub: id, role: z.enum(['guide', 'tourist', 'admin']), exp: z.number().int() })
      .parse(jwt.verify(header.slice(7), secret, { algorithms: ['HS256'] }));
  } catch {
    fail('UNAUTHORIZED', 401);
  }
  if (claims.role === 'tourist') fail('FORBIDDEN', 403);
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
      if (['GUIDE_REQUIRED', 'NOT_CONFIRMED', 'EXPIRED'].includes(error.message)) fail(error.message, 409);
    }
    fail('SERVICE_UNAVAILABLE', 503);
  }
}

@Controller()
export class Api {
  constructor(private tickets: TicketService) {}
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
