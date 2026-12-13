import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
  randomUUID,
  timingSafeEqual,
  type KeyObject,
} from 'node:crypto';
import { z } from 'zod';
const uuid = z.string().uuid();
const fields = z
  .object({ ticketId: uuid, departureId: uuid, exp: z.number().int().positive().safe(), nonce: uuid })
  .strict();
const signed = fields.extend({ sig: z.string().regex(/^[\w-]{43}$/) });
const compact = z
  .object({
    v: z.literal(2),
    t: uuid,
    d: uuid,
    exp: fields.shape.exp,
    n: uuid,
    kid: z.string().regex(/^[a-f0-9]{16}$/),
    s: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
  })
  .strict();
type Claims = z.infer<typeof fields>;
export type Ticket = z.infer<typeof signed>;
const bytes = (t: Claims, kid: string) =>
  Buffer.from([t.ticketId, t.departureId, t.exp, t.nonce, kid].join('.'), 'ascii');
export class TicketCodec {
  private keys = new Map<string, KeyObject>();
  private privateKey?: KeyObject;
  private current?: string;
  constructor(
    private secret: string,
    pem?: string,
    previous: string[] = [],
  ) {
    if (Buffer.byteLength(secret) < 32) throw new Error('QR_HMAC_SECRET must contain at least 32 bytes');
    for (const pub of previous) this.register(createPublicKey(pub));
    if (pem) {
      this.privateKey = createPrivateKey(pem.replaceAll('\\n', '\n'));
      this.current = this.register(createPublicKey(this.privateKey));
    }
  }
  private register(key: KeyObject) {
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Ed25519 key required');
    const kid = createHash('sha256')
      .update(key.export({ format: 'pem', type: 'spki' }))
      .digest('hex')
      .slice(0, 16);
    this.keys.set(kid, key);
    return kid;
  }
  publicKey() {
    if (!this.current) throw new Error('KEY_UNAVAILABLE');
    return {
      keyId: this.current,
      publicKeyPem: this.keys.get(this.current)!.export({ format: 'pem', type: 'spki' }).toString(),
      algorithm: 'Ed25519',
    };
  }
  private legacy({ ticketId, departureId, exp, nonce }: Claims) {
    return createHmac('sha256', this.secret)
      .update(JSON.stringify({ ticketId, departureId, exp, nonce }))
      .digest('base64url');
  }
  issue(departureId: string, expiresAt: Date): Ticket {
    const t = fields.parse({
      ticketId: randomUUID(),
      departureId,
      exp: Math.floor(+expiresAt / 1000),
      nonce: randomUUID(),
    });
    // Migration 003 still has one text signature column. The prefix identifies
    // the key without exposing the private key or modifying legacy rows.
    const sig =
      this.current && this.privateKey
        ? this.current + '.' + sign(null, bytes(t, this.current), this.privateKey).toString('base64')
        : this.legacy(t);
    return { ...t, sig };
  }
  encode(t: Ticket) {
    const [kid, s] = t.sig.split('.');
    const body = s
      ? compact.parse({ v: 2, t: t.ticketId, d: t.departureId, exp: t.exp, n: t.nonce, kid, s })
      : signed.parse(t);
    return Buffer.from(JSON.stringify(body)).toString('base64url');
  }
  verify(raw: string, departureId?: string, now = Date.now()) {
    if (raw.length > 1024) return 'INVALID' as const;
    let ticket: Ticket;
    try {
      const input = JSON.parse(Buffer.from(raw, 'base64url').toString());
      if (input.v === 2) {
        const x = compact.parse(input);
        ticket = { ticketId: x.t, departureId: x.d, exp: x.exp, nonce: x.n, sig: x.kid + '.' + x.s };
        const key = this.keys.get(x.kid);
        if (!key || !verify(null, bytes(ticket, x.kid), key, Buffer.from(x.s, 'base64'))) return 'INVALID' as const;
      } else {
        ticket = signed.parse(input);
        if (!timingSafeEqual(Buffer.from(ticket.sig), Buffer.from(this.legacy(ticket)))) return 'INVALID' as const;
      }
      if (this.encode(ticket) !== raw) return 'INVALID' as const;
    } catch {
      return 'INVALID' as const;
    }
    if (departureId && ticket.departureId !== departureId) return 'WRONG_DEPARTURE' as const;
    if (ticket.exp * 1000 <= now) return 'EXPIRED' as const;
    return ticket;
  }
}
