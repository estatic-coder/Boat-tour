import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DomainEventType, EventEnvelope } from '@excursions/shared-types';

export interface QrPayloadObject {
  t: string;
  d: string;
  exp: number;
  n: string;
  s: string;
}

function canonicalMessage(t: string, d: string, exp: number, n: string): string {
  return `${t}.${d}.${exp}.${n}`;
}

export function signQrPayload(
  params: { ticketId: string; departureId: string; expiresAt: Date; nonce: string },
  secret: string,
): { qrPayload: string; hmacSig: string } {
  const exp = Math.floor(params.expiresAt.getTime() / 1000);
  const msg = canonicalMessage(params.ticketId, params.departureId, exp, params.nonce);
  const hmacSig = createHmac('sha256', secret).update(msg).digest('hex');
  const payload: QrPayloadObject = {
    t: params.ticketId,
    d: params.departureId,
    exp,
    n: params.nonce,
    s: hmacSig,
  };
  const qrPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { qrPayload, hmacSig };
}

export function verifyQrPayload(
  qrPayload: string,
  expectedDepartureId: string,
  secret: string,
  nowMs: number = Date.now(),
):
  | { valid: true; parsed: QrPayloadObject }
  | { valid: false; reason: 'INVALID_SIGNATURE' | 'EXPIRED' | 'WRONG_DEPARTURE'; parsed?: QrPayloadObject } {
  let parsed: QrPayloadObject;
  try {
    const raw = Buffer.from(qrPayload, 'base64url').toString('utf8');
    parsed = JSON.parse(raw) as QrPayloadObject;
    if (
      typeof parsed.t !== 'string' ||
      typeof parsed.d !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.n !== 'string' ||
      typeof parsed.s !== 'string'
    ) {
      return { valid: false, reason: 'INVALID_SIGNATURE' };
    }
  } catch {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  const msg = canonicalMessage(parsed.t, parsed.d, parsed.exp, parsed.n);
  const expectedSig = createHmac('sha256', secret).update(msg).digest('hex');
  const a = Buffer.from(parsed.s, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_SIGNATURE', parsed };
  }

  if (parsed.exp * 1000 < nowMs) {
    return { valid: false, reason: 'EXPIRED', parsed };
  }

  if (expectedDepartureId && parsed.d !== expectedDepartureId) {
    return { valid: false, reason: 'WRONG_DEPARTURE', parsed };
  }

  return { valid: true, parsed };
}

export function createEventEnvelope<T>(
  eventType: DomainEventType,
  producer: EventEnvelope['producer'],
  aggregateId: string,
  payload: T,
  correlationId?: string,
): EventEnvelope<T> {
  return {
    eventId: randomUUID(),
    eventType,
    schemaVersion: '1.0',
    occurredAt: new Date().toISOString(),
    producer,
    correlationId: correlationId ?? randomUUID(),
    aggregateId,
    payload,
  };
}
