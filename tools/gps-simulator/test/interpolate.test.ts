import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  distanceToRouteM,
  etaMinutes,
  haversineM,
  interpolateRoute,
  routeLengthM,
} from '../src/interpolate.js';
import { GpsSimulator } from '../src/simulator.js';

const EW = [
  { lat: 10, lng: 77, label: 'start' },
  { lat: 10, lng: 78, label: 'end' },
];

describe('gps-simulator interpolation', () => {
  it('haversine: 1 degree of latitude is ~111.2 km', () => {
    const d = haversineM({ lat: 10, lng: 77 }, { lat: 11, lng: 77 });
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });

  it('midpoint lands at segment middle with eastward heading', () => {
    const mid = interpolateRoute(EW, 0.5);
    expect(mid.lat).toBeCloseTo(10, 5);
    expect(mid.lng).toBeCloseTo(77.5, 5);
    expect(Math.abs(mid.headingDeg - 90)).toBeLessThan(2);
    expect(mid.fraction).toBe(0.5);
  });

  it('bearingDeg: due north is 0', () => {
    expect(bearingDeg({ lat: 10, lng: 77 }, { lat: 11, lng: 77 })).toBeCloseTo(0, 5);
  });

  it('fractions clamp to [0,1] and distance never exceeds route length', () => {
    const total = routeLengthM(EW);
    expect(interpolateRoute(EW, -1).distanceM).toBe(0);
    const end = interpolateRoute(EW, 2);
    expect(end.fraction).toBe(1);
    expect(end.distanceM).toBeCloseTo(total, 5);
    expect(end.lat).toBe(10);
    expect(end.lng).toBe(78);
  });

  it('etaMinutes decreases with remaining distance and is 0 at arrival', () => {
    expect(etaMinutes(0, 30)).toBe(0);
    expect(etaMinutes(30_000, 30)).toBe(60);
    expect(etaMinutes(15_000, 30)).toBeLessThan(etaMinutes(30_000, 30));
  });

  it('simulator walks NOT_STARTED -> EN_ROUTE -> ARRIVED with a valid envelope', () => {
    const sim = new GpsSimulator({
      routeId: 'test',
      waypoints: EW,
      departureId: '44444444-4444-4444-8444-444444444401',
      startDelayMs: 1000,
      speedKmh: 36,
    });
    const total = sim.totalDurationMs();
    expect(total).toBeGreaterThan(0);
    const early = sim.tickAt(500);
    expect(early.payload.guideStatus).toBe('NOT_STARTED');
    const mid = sim.tickAt(1000 + total / 2);
    expect(mid.payload.guideStatus).toBe('EN_ROUTE');
    expect(mid.payload.lng).toBeGreaterThan(77);
    expect(mid.payload.lng).toBeLessThan(78);
    const done = sim.tickAt(1000 + total + 5000);
    expect(done.payload.guideStatus).toBe('ARRIVED');
    expect(done.payload.etaMinutes).toBe(0);
    expect(done.type).toBe('pickup.location.updated');
    expect(done.key).toBe(done.payload.departureId);
    expect(done.version).toBe(1);
  });

  it('distanceToRouteM is ~0 on-route and grows off-route', () => {
    const mid = interpolateRoute(EW, 0.5);
    expect(distanceToRouteM({ lat: mid.lat, lng: mid.lng }, EW)).toBeLessThan(2);
    expect(distanceToRouteM({ lat: 10.01, lng: 77.5 }, EW)).toBeGreaterThan(900);
  });

  it('progress is monotonic and phases advance to COMPLETED', () => {
    const sim = new GpsSimulator({ routeId: 't', waypoints: EW, departureId: 'd1', speedKmh: 36 });
    const total = sim.totalDurationMs();
    const phases: string[] = [];
    let last = -1;
    let monotonic = true;
    for (let f = 0; f <= 1.001; f += 0.05) {
      const e = sim.tickAt(total * f);
      if (e.payload.progressPct < last) monotonic = false;
      last = e.payload.progressPct;
      phases.push(e.payload.tripPhase);
    }
    phases.push(sim.tickAt(total + 1000).payload.tripPhase);
    expect(monotonic).toBe(true);
    expect(phases).toContain('APPROACHING');
    expect(phases[phases.length - 2]).toBe('ARRIVED');
    expect(phases[phases.length - 1]).toBe('COMPLETED');
    expect(phases[phases.length - 1]).not.toBe(phases[0]);
  });
});
