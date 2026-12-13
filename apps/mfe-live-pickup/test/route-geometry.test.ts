import { describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import {
  bearingDegrees,
  buildRouteProfile,
  deriveTripPhase,
  interpolateRouteAtProgress,
  projectLatLngOntoRoute,
} from '../src/route-geometry';

describe('F10 Boat Journey GeoJSON LineString Route Engine', () => {
  const curvedLine: Array<[number, number]> = [
    [76.3308, 9.4932],
    [76.3369, 9.4964],
    [76.3435, 9.5009],
    [76.3504, 9.5042],
  ];
  const stops = [
    { id: 's1', label: 'Canal Landing', kind: 'waypoint' as const, lat: 9.4932, lng: 76.3308 },
    { id: 's2', label: 'Finishing Point Jetty', kind: 'pickup' as const, lat: 9.5009, lng: 76.3435 },
    { id: 's3', label: 'Vembanad Mooring', kind: 'dock' as const, lat: 9.5042, lng: 76.3504 },
  ];

  it('interpolates along curved waterway segments within <2m of the polyline across 0-100%', () => {
    const profile = buildRouteProfile(DEMO_IDS.departures.alleppeyMorning, curvedLine, stops);
    expect(profile.totalMeters).toBeGreaterThan(2000);

    for (let pct = 0; pct <= 100; pct += 10) {
      const sample = interpolateRouteAtProgress(profile, (profile.totalMeters * pct) / 100);
      const proj = projectLatLngOntoRoute(profile, sample.lat, sample.lng);
      expect(proj.deviationMeters).toBeLessThanOrEqual(2);
      expect(sample.bearingDeg).toBeGreaterThanOrEqual(0);
      expect(sample.bearingDeg).toBeLessThan(360);
      expect(sample.progressPct).toBeCloseTo(pct, 0);
    }
  });

  it('marks intermediate and pickup stops completed monotonically as distance advances', () => {
    const profile = buildRouteProfile(DEMO_IDS.departures.alleppeyMorning, curvedLine, stops);
    const start = interpolateRouteAtProgress(profile, 0);
    expect(start.completedStopIds).toContain('s1');
    expect(start.completedStopIds).not.toContain('s2');

    const arrived = interpolateRouteAtProgress(profile, profile.totalMeters);
    expect(arrived.completedStopIds).toEqual(['s1', 's2', 's3']);
    expect(arrived.distanceRemainingMeters).toBe(0);
  });

  it('computes compass bearings accurately', () => {
    const north = bearingDegrees({ lat: 9.49, lng: 76.34 }, { lat: 9.5, lng: 76.34 });
    expect(north).toBeCloseTo(0, 1);
    const east = bearingDegrees({ lat: 9.49, lng: 76.34 }, { lat: 9.49, lng: 76.35 });
    expect(east).toBeCloseTo(90, 0);
  });

  it('maps snapshot states monotonically across all 5 TripPhase values', () => {
    const base = {
      departureId: DEMO_IDS.departures.alleppeyMorning,
      pickupStatus: 'NOT_STARTED' as const,
      pickupPoint: { label: 'Jetty', lat: 9.5009, lng: 76.3435 },
      lastReportedLocation: null,
      confirmedArrivalAt: null,
      etaMinutes: null,
      routeWaypoints: [],
    };
    expect(deriveTripPhase(base, 0)).toBe('BOARDING');
    expect(
      deriveTripPhase(
        {
          ...base,
          pickupStatus: 'EN_ROUTE',
          etaMinutes: 9,
          lastReportedLocation: { lat: 9.496, lng: 76.337, reportedAt: new Date().toISOString(), speedKmh: 18 },
        },
        42,
      ),
    ).toBe('CRUISING');
    expect(
      deriveTripPhase(
        {
          ...base,
          pickupStatus: 'EN_ROUTE',
          etaMinutes: 4,
          lastReportedLocation: { lat: 9.5, lng: 76.342, reportedAt: new Date().toISOString(), speedKmh: 14 },
        },
        78,
      ),
    ).toBe('APPROACHING');
    expect(
      deriveTripPhase(
        { ...base, pickupStatus: 'ARRIVED', etaMinutes: 0, confirmedArrivalAt: new Date().toISOString() },
        82,
      ),
    ).toBe('ARRIVED');
    expect(deriveTripPhase({ ...base, pickupStatus: 'ARRIVED' }, 100, true)).toBe('COMPLETED');
  });
});
