import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Phone-number storage helpers (F11).
 * Format: `v1:<iv b64url>:<tag b64url>:<ct b64url>` AES-256-GCM with a
 * 32-byte hex key from PHONE_ENCRYPTION_KEY. Without a key, values are
 * stored as `DEMO:<plain>` — a dev-seed-only convention for clearly-fake
 * demo numbers; production deployments must set the key (decrypt of v1:
 * values fails closed to null without it).
 */
function keyBuffer(keyHex?: string): Buffer | null {
  if (!keyHex) return null;
  try {
    const buf = Buffer.from(keyHex, 'hex');
    return buf.length === 32 ? buf : null;
  } catch {
    return null;
  }
}

export function encryptPhoneE164(plain: string, keyHex?: string): string {
  const key = keyBuffer(keyHex);
  if (!key) return `DEMO:${plain}`;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`;
}

export function decryptPhoneE164(stored: string | null, keyHex?: string): string | null {
  if (!stored) return null;
  if (stored.startsWith('DEMO:')) return stored.slice('DEMO:'.length);
  if (!stored.startsWith('v1:')) return null;
  const key = keyBuffer(keyHex);
  if (!key) return null;
  try {
    const [, ivB64, tagB64, ctB64] = stored.split(':');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Display masking only: +91*****1234 style (country code + last 4). */
export function maskPhoneE164(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  // Common case: +91 followed by 10 digits → +91*****NNNN (spec example format).
  if (digits.length === 12 && digits.startsWith('91')) return `+91*****${digits.slice(-4)}`;
  const m = phone.match(/^\+(\d{1,3})\d+(\d{4})$/);
  if (m) return `+${m[1]}*****${m[2]}`;
  return phone.length > 4 ? `*****${phone.slice(-4)}` : '*****';
}
