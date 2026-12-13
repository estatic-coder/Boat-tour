import { describe, expect, it } from 'vitest';
import { maskPhoneNumber, validateE164Phone } from '../../../packages/ui-kit/src/v2-1-components';

describe('F11 Voice Consent & Phone Masking Helpers', () => {
  it('allows blank optional phone without validation error', () => {
    const res = validateE164Phone('+91', '');
    expect(res.valid).toBe(true);
    expect(res.e164).toBeNull();
    expect(res.error).toBeNull();
  });

  it('validates clean E.164 phone numbers and rejects too-short strings', () => {
    const valid = validateE164Phone('+91', '98765 43210');
    expect(valid.valid).toBe(true);
    expect(valid.e164).toBe('+919876543210');

    const bad = validateE164Phone('+91', '123');
    expect(bad.valid).toBe(false);
    expect(bad.error).toContain('E.164');
  });

  it('masks PII in phone numbers to keep only country prefix and last 4 digits', () => {
    expect(maskPhoneNumber('+919876543210')).toBe('+91******3210');
    expect(maskPhoneNumber('+14155551234')).toBe('+1******1234');
    expect(maskPhoneNumber(null)).toBe('Not provided');
  });
});
