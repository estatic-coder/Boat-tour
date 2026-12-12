import { describe, expect, it } from 'vitest';
import { computeOnDeviceWalkEstimate, haversineMeters } from '../src/pickup-assistant';

describe('F4 On-Device Pickup Assistant ("Can I make it?")', () => {
  const jetty = { lat: 9.5009, lng: 76.3435 };

  it('computes accurate Haversine walking distance and comfortable leave-in time', () => {
    const nearbyHotel = { lat: 9.4979, lng: 76.3435 }; // ~334m south
    const meters = haversineMeters(nearbyHotel, jetty);
    expect(meters).toBeGreaterThan(280);
    expect(meters).toBeLessThan(390);

    const est = computeOnDeviceWalkEstimate(nearbyHotel, jetty, 15);
    expect(est.verdict).toBe('COMFORTABLE');
    expect(est.leaveInMinutes).toBeGreaterThan(0);
    expect(est.message).toContain('Leave in');
  });

  it('flags LEAVE_NOW when walking time closely matches shuttle ETA', () => {
    const midPoint = { lat: 9.495, lng: 76.3435 }; // ~656m -> ~9 min
    const est = computeOnDeviceWalkEstimate(midPoint, jetty, 10);
    expect(est.verdict).toBe('LEAVE_NOW');
    expect(est.leaveInMinutes).toBe(0);
  });

  it('flags RUSH when walking takes longer than shuttle ETA', () => {
    const farPoint = { lat: 9.485, lng: 76.3435 }; // ~1768m -> ~24 min
    const est = computeOnDeviceWalkEstimate(farPoint, jetty, 5);
    expect(est.verdict).toBe('RUSH');
    expect(est.message).toContain('tight');
  });
});
