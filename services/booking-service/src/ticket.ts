import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const fields = z
  .object({
    ticketId: z.string().uuid(),
    departureId: z.string().uuid(),
    exp: z.number().int().positive().safe(),
    nonce: z.string().uuid(),
  })
  .strict();
const signed = fields.extend({ sig: z.string().regex(/^[\w-]{43}$/) });
type Claims = z.infer<typeof fields>;
export type Ticket = z.infer<typeof signed>;

export class TicketCodec {
  constructor(private readonly secret: string) {
    if (Buffer.byteLength(secret) < 32) throw new Error('QR_HMAC_SECRET must contain at least 32 bytes');
  }
  private sign({ ticketId, departureId, exp, nonce }: Claims) {
    return createHmac('sha256', this.secret)
      .update(JSON.stringify({ ticketId, departureId, exp, nonce }))
      .digest('base64url');
  }
  issue(departureId: string, expiresAt: Date): Ticket {
    const claims = fields.parse({
      ticketId: randomUUID(),
      departureId,
      exp: Math.floor(expiresAt.getTime() / 1000),
      nonce: randomUUID(),
    });
    return { ...claims, sig: this.sign(claims) };
  }
  encode(ticket: Ticket) {
    return Buffer.from(JSON.stringify(signed.parse(ticket))).toString('base64url');
  }
  verify(raw: string, departureId?: string, now = Date.now()) {
    if (raw.length > 1024) return 'INVALID' as const;
    let ticket: Ticket;
    try {
      ticket = signed.parse(JSON.parse(Buffer.from(raw, 'base64url').toString()));
    } catch {
      return 'INVALID' as const;
    }
    if (this.encode(ticket) !== raw || !timingSafeEqual(Buffer.from(ticket.sig), Buffer.from(this.sign(ticket))))
      return 'INVALID' as const;
    if (departureId && ticket.departureId !== departureId) return 'WRONG_DEPARTURE' as const;
    if (ticket.exp * 1000 <= now) return 'EXPIRED' as const;
    return ticket;
  }
}
