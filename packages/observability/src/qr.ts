import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  timingSafeEqual,
  verify,
} from 'node:crypto';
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

/** ---- V2 Ed25519 QR (contracts-v2 F8; ADR-010) ---- */

export interface QrPayloadV2Object {
  v: 2;
  t: string;
  d: string;
  exp: number;
  n: string;
  kid: string;
  s: string;
}

/** Env values often carry literal \\n escapes; normalise to real newlines. */
export function normalizePem(pem: string | undefined): string | undefined {
  if (!pem) return undefined;
  const normalized = pem.includes('\\n') ? pem.replace(/\\n/g, '\n') : pem;
  return normalized.trim() ? normalized : undefined;
}

/** kid = first 16 hex chars of SHA-256(trimmed publicKeyPem UTF-8). Trimming
 *  makes kid identical whether the PEM came from env, derivation, or file. */
export function ed25519KeyId(publicKeyPem: string): string {
  return createHash('sha256').update(publicKeyPem.trim(), 'utf8').digest('hex').slice(0, 16);
}

export function derivePublicKeyPem(privateKeyPem: string): string {
  return createPublicKey(createPrivateKey(privateKeyPem)).export({ type: 'spki', format: 'pem' }) as string;
}

function canonicalMessageV2(t: string, d: string, exp: number, n: string, kid: string): string {
  return `${t}.${d}.${exp}.${n}.${kid}`;
}

export function signQrPayloadV2(
  params: { ticketId: string; departureId: string; expiresAt: Date; nonce: string },
  privateKeyPem: string,
  keyId: string,
): { qrPayload: string; signature: string } {
  const exp = Math.floor(params.expiresAt.getTime() / 1000);
  const msg = canonicalMessageV2(params.ticketId, params.departureId, exp, params.nonce, keyId);
  const signature = sign(null, Buffer.from(msg, 'utf8'), createPrivateKey(privateKeyPem)).toString('base64url');
  const payload: QrPayloadV2Object = {
    v: 2,
    t: params.ticketId,
    d: params.departureId,
    exp,
    n: params.nonce,
    kid: keyId,
    s: signature,
  };
  return { qrPayload: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url'), signature };
}

export function verifyEd25519Signature(message: string, signatureB64: string, publicKeyPem: string): boolean {
  try {
    return verify(null, Buffer.from(message, 'utf8'), createPublicKey(publicKeyPem), Buffer.from(signatureB64, 'base64url'));
  } catch {
    return false;
  }
}

export function verifyQrPayloadV2(
  qrPayload: string,
  expectedDepartureId: string,
  publicKeyPem: string,
  nowMs: number = Date.now(),
):
  | { valid: true; parsed: QrPayloadV2Object }
  | { valid: false; reason: 'INVALID_SIGNATURE' | 'EXPIRED' | 'WRONG_DEPARTURE'; parsed?: QrPayloadV2Object } {
  let parsed: QrPayloadV2Object;
  try {
    parsed = JSON.parse(Buffer.from(qrPayload, 'base64url').toString('utf8')) as QrPayloadV2Object;
    if (
      parsed.v !== 2 ||
      typeof parsed.t !== 'string' ||
      typeof parsed.d !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.n !== 'string' ||
      typeof parsed.kid !== 'string' ||
      typeof parsed.s !== 'string'
    ) {
      return { valid: false, reason: 'INVALID_SIGNATURE' };
    }
  } catch {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }
  if (parsed.kid !== ed25519KeyId(publicKeyPem)) {
    return { valid: false, reason: 'INVALID_SIGNATURE', parsed };
  }
  const msg = canonicalMessageV2(parsed.t, parsed.d, parsed.exp, parsed.n, parsed.kid);
  if (!verifyEd25519Signature(msg, parsed.s, publicKeyPem)) {
    return { valid: false, reason: 'INVALID_SIGNATURE', parsed };
  }
  if (parsed.exp * 1000 < nowMs) return { valid: false, reason: 'EXPIRED', parsed };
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
