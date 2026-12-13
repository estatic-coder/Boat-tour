import type { OfflineBundleDto } from '@excursions/ui-kit';
const bytes = (base64: string) => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const encode = (value: string) => new TextEncoder().encode(value);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export async function verifyOffline(payload: string, departureId: string, bundle: OfflineBundleDto, now = Date.now()) {
  const invalid = { result: 'INVALID_SIGNATURE' as const, ticketId: null };
  if (!bundle || bundle.algorithm !== 'Ed25519' || !(Date.parse(bundle.expiresAt) > now)) return invalid;
  try {
    const qr = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    if (Object.keys(qr).sort().join() !== 'd,exp,kid,n,s,t,v' || qr.v !== 2 ||
        ![qr.t,qr.d,qr.n].every(x => typeof x === 'string' && uuid.test(x)) ||
        !Number.isSafeInteger(qr.exp) || qr.kid !== bundle.keyId || typeof qr.s !== 'string') return invalid;
    const fingerprint = new Uint8Array(await crypto.subtle.digest('SHA-256', encode(bundle.publicKeyPem)));
    if (Array.from(fingerprint.slice(0,8), x => x.toString(16).padStart(2,'0')).join('') !== qr.kid) return invalid;
    const der = bytes(bundle.publicKeyPem.replace(/-----[^-]+-----|\s/g, ''));
    const key = await crypto.subtle.importKey('spki', der, 'Ed25519', false, ['verify']);
    const data = encode([qr.t,qr.d,qr.exp,qr.n,qr.kid].join('.'));
    if (btoa(atob(qr.s)) !== qr.s || !await crypto.subtle.verify('Ed25519', key, bytes(qr.s), data)) return invalid;
    const ticketId: string = qr.t;
    if (qr.d !== departureId) return { result: 'WRONG_DEPARTURE' as const, ticketId };
    if (qr.exp * 1000 <= now) return { result: 'EXPIRED' as const, ticketId };
    const ticket = bundle.manifest.find(m => m.departureId === departureId)?.tickets.find(t => t.ticketId === ticketId);
    if (!ticket) return invalid;
    return { result: 'VALID' as const, ticketId, seats: ticket.seats, entry: {
      ticketId, departureId, checkedInAt: new Date(now).toISOString(), kid: bundle.keyId, signature: String(qr.s)
    }};
  } catch {
    return invalid;
  }
}
