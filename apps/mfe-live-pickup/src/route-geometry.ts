import { DEMO_IDS, type PickupSnapshot } from '@excursions/shared-types';
import { haversineMeters, type GeoPoint } from './pickup-assistant';

export type TripPhase = 'BOARDING' | 'CRUISING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED';

export interface RouteStopNode {
  id: string;
  label: string;
  kind: 'pickup' | 'waypoint' | 'dock';
  lat: number;
  lng: number;
  distanceMeters: number;
}

export interface RouteProfile {
  departureId: string;
  /** Ordered [lng, lat] pairs per GeoJSON LineString specification */
  coordinates: Array<[number, number]>;
  /** Cumulative arc-length at each vertex in meters */
  cumulativeMeters: number[];
  totalMeters: number;
  stops: RouteStopNode[];
}

export interface RouteSample {
  lat: number;
  lng: number;
  bearingDeg: number;
  progressMeters: number;
  progressPct: number;
  distanceRemainingMeters: number;
  travelledCoords: Array<[number, number]>;
  completedStopIds: string[];
  activeStop: RouteStopNode | null;
}

/**
 * Accurate OpenStreetMap Alappuzha Finishing Point -> Punnamada Lake -> National Waterway 3 (NW3)
 * -> Kuttanad Kayal waterway LineString (avoids land/paddy crossings).
 */
export const ALLEPPEY_OSM_WATERWAY_COORDS: Array<[number, number]> = [
  [76.348338, 9.500068], [76.348398, 9.50017], [76.349115, 9.500061], [76.349195, 9.499967],
  [76.349324, 9.50003], [76.350342, 9.49988], [76.352426, 9.500074], [76.35281, 9.50022],
  [76.352803, 9.500461], [76.352996, 9.501328], [76.353249, 9.502803], [76.353368, 9.503534],
  [76.353304, 9.504407], [76.353392, 9.504965], [76.35354, 9.505729], [76.353623, 9.50623],
  [76.35371, 9.506952], [76.353735, 9.507158], [76.353902, 9.508266], [76.354006, 9.508698],
  [76.35399, 9.509162], [76.354019, 9.50983], [76.354054, 9.510491], [76.354157, 9.511402],
  [76.354329, 9.511962], [76.3545, 9.512644], [76.354791, 9.513643], [76.355153, 9.514656],
  [76.355504, 9.515568], [76.35595, 9.517486], [76.356293, 9.518948], [76.356931, 9.521534],
  [76.357146, 9.52228], [76.357241, 9.522768], [76.357355, 9.523686], [76.357618, 9.524879],
  [76.357668, 9.525104], [76.357998, 9.526037], [76.358206, 9.52643], [76.358429, 9.52654],
  [76.358795, 9.526666], [76.35929, 9.526737], [76.363163, 9.526729], [76.375353, 9.531878],
  [76.37782, 9.532718], [76.380493, 9.533874], [76.381819, 9.534028], [76.383067, 9.534469],
  [76.388052, 9.53621], [76.392228, 9.537705], [76.392934, 9.53793], [76.396176, 9.539123],
  [76.401134, 9.540907], [76.402726, 9.541517], [76.403316, 9.541731], [76.406156, 9.543038],
  [76.406429, 9.543626], [76.417768, 9.546966], [76.418432, 9.54642],
];

export const ALLEPPEY_OSM_WATERWAY_STOPS: Array<{
  id: string;
  label: string;
  kind: RouteStopNode['kind'];
  lat: number;
  lng: number;
}> = [
  { id: '13131313-1313-4131-8131-131313131301', label: 'Alappuzha Finishing Point Jetty', kind: 'pickup', lat: 9.500068, lng: 76.348338 },
  { id: '13131313-1313-4131-8131-131313131302', label: 'Punnamada Lake · Nehru Pavilion', kind: 'waypoint', lat: 9.500461, lng: 76.352803 },
  { id: '13131313-1313-4131-8131-131313131304', label: 'Vembanad Backwater Channel (NW3)', kind: 'waypoint', lat: 9.531878, lng: 76.375353 },
  { id: '13131313-1313-4131-8131-131313131303', label: 'Kuttanad Kayal Dock', kind: 'dock', lat: 9.54642, lng: 76.418432 },
];

export function isSyntheticAlleppeyRoute(coordinates: number[][] | undefined): boolean {
  if (!coordinates || coordinates.length < 2) return false;
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  if (first.length < 2 || last.length < 2) return false;
  return (
    Math.hypot(first[0] - 76.3388, first[1] - 9.495) < 0.0025 &&
    Math.hypot(last[0] - 76.415, last[1] - 9.562) < 0.0025
  );
}

/**
 * Curved Kerala waterway/corridor GeoJSON LineString routes keyed by departureId.
 * Falls back cleanly to snapshot waypoints when no explicit GeoJSON curve is present.
 */
const SEEDED_KERALA_ROUTES: Record<
  string,
  { coordinates: Array<[number, number]>; stops: Array<{ id: string; label: string; kind: RouteStopNode['kind']; lat: number; lng: number }> }
> = {
  [DEMO_IDS.departures.alleppeyMorning]: {
    coordinates: ALLEPPEY_OSM_WATERWAY_COORDS,
    stops: ALLEPPEY_OSM_WATERWAY_STOPS,
  },
  [DEMO_IDS.departures.alleppeyCoveredAlt]: {
    coordinates: ALLEPPEY_OSM_WATERWAY_COORDS,
    stops: ALLEPPEY_OSM_WATERWAY_STOPS,
  },
  [DEMO_IDS.departures.munnarSunrise]: {
    coordinates: [
      [77.0548, 10.1235],
      [77.0581, 10.1262],
      [77.0619, 10.1288],
      [77.0654, 10.1309],
    ],
    stops: [
      { id: 'stop-1', label: 'Munnar Town Coach Bay', kind: 'waypoint', lat: 10.1235, lng: 77.0548 },
      { id: 'stop-2', label: 'Rajamalai Ridge Switchback', kind: 'waypoint', lat: 10.1288, lng: 77.0619 },
      { id: 'stop-3', label: 'Rajamalai Base Gate', kind: 'pickup', lat: 10.1309, lng: 77.0654 },
    ],
  },
  [DEMO_IDS.departures.trivandrumMissingGuide]: {
    coordinates: [
      [76.9395, 8.4778],
      [76.9422, 8.4801],
      [76.9451, 8.4822],
      [76.9478, 8.4839],
    ],
    stops: [
      { id: 'stop-1', label: 'Thampanoor Bus Concierge', kind: 'waypoint', lat: 8.4778, lng: 76.9395 },
      { id: 'stop-2', label: 'Chalai Spice Arch', kind: 'waypoint', lat: 8.4822, lng: 76.9451 },
      { id: 'stop-3', label: 'East Fort Heritage Arch', kind: 'pickup', lat: 8.4839, lng: 76.9478 },
    ],
  },
};

/** Computes initial compass bearing in degrees [0, 360) from point A to point B. */
export function bearingDegrees(from: GeoPoint, to: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(from.lat);
  const phi2 = toRad(to.lat);
  const dLambda = toRad(to.lng - from.lng);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = toDeg(Math.atan2(y, x));
  return ((theta % 360) + 360) % 360;
}

/** Builds a cumulative arc-length profile from GeoJSON [lng, lat] coordinates and stops. */
export function buildRouteProfile(
  departureId: string,
  coordinates: Array<[number, number]>,
  rawStops: Array<{ id: string; label: string; kind: RouteStopNode['kind']; lat: number; lng: number }>,
): RouteProfile {
  const safeCoords: Array<[number, number]> =
    coordinates.length >= 2 ? coordinates : [...coordinates, coordinates[0] ?? [76.3435, 9.5009]];
  const cumulativeMeters: number[] = [0];
  for (let i = 1; i < safeCoords.length; i++) {
    const prev: GeoPoint = { lng: safeCoords[i - 1][0], lat: safeCoords[i - 1][1] };
    const curr: GeoPoint = { lng: safeCoords[i][0], lat: safeCoords[i][1] };
    cumulativeMeters.push(cumulativeMeters[i - 1] + haversineMeters(prev, curr));
  }
  const totalMeters = Math.max(1, cumulativeMeters[cumulativeMeters.length - 1]);

  const baseProfile: RouteProfile = {
    departureId,
    coordinates: safeCoords,
    cumulativeMeters,
    totalMeters,
    stops: [],
  };
  baseProfile.stops = rawStops.map((s) => ({
    ...s,
    distanceMeters: projectLatLngOntoRoute(baseProfile, s.lat, s.lng).progressMeters,
  }));
  return baseProfile;
}

/** Resolves the route profile for a PickupSnapshot (uses seeded GeoJSON curve or waypoint chain). */
export function resolveRouteProfileForSnapshot(snapshot: PickupSnapshot): RouteProfile {
  const seeded = SEEDED_KERALA_ROUTES[snapshot.departureId];
  if (seeded) {
    return buildRouteProfile(snapshot.departureId, seeded.coordinates, seeded.stops);
  }
  const waypointCoords: Array<[number, number]> = snapshot.routeWaypoints.map((w) => [w.lng, w.lat]);
  if (waypointCoords.length === 0) {
    waypointCoords.push([snapshot.pickupPoint.lng - 0.004, snapshot.pickupPoint.lat - 0.004]);
  }
  const last = waypointCoords[waypointCoords.length - 1];
  if (Math.abs(last[0] - snapshot.pickupPoint.lng) > 1e-5 || Math.abs(last[1] - snapshot.pickupPoint.lat) > 1e-5) {
    waypointCoords.push([snapshot.pickupPoint.lng, snapshot.pickupPoint.lat]);
  }
  const stops = snapshot.routeWaypoints.map((w, idx) => ({
    id: `wp-${idx}`,
    label: w.label,
    kind: (idx === snapshot.routeWaypoints.length - 1 ? 'pickup' : 'waypoint') as RouteStopNode['kind'],
    lat: w.lat,
    lng: w.lng,
  }));
  return buildRouteProfile(snapshot.departureId, waypointCoords, stops);
}

/** Samples exact position, tangent bearing, and travelled polyline coordinates at progressMeters along route. */
export function interpolateRouteAtProgress(profile: RouteProfile, rawProgressMeters: number): RouteSample {
  const clamped = Math.max(0, Math.min(profile.totalMeters, rawProgressMeters));
  const { coordinates, cumulativeMeters, totalMeters, stops } = profile;

  let segIdx = 0;
  for (let i = 0; i < cumulativeMeters.length - 1; i++) {
    if (clamped >= cumulativeMeters[i] && clamped <= cumulativeMeters[i + 1]) {
      segIdx = i;
      break;
    }
    if (clamped > cumulativeMeters[i + 1]) {
      segIdx = i + 1;
    }
  }
  segIdx = Math.min(segIdx, Math.max(0, coordinates.length - 2));

  const segStartDist = cumulativeMeters[segIdx];
  const segEndDist = cumulativeMeters[segIdx + 1] ?? segStartDist;
  const segLen = Math.max(1e-6, segEndDist - segStartDist);
  const t = segEndDist > segStartDist ? Math.max(0, Math.min(1, (clamped - segStartDist) / segLen)) : 0;

  const [lng1, lat1] = coordinates[segIdx];
  const [lng2, lat2] = coordinates[segIdx + 1] ?? coordinates[segIdx];
  const lat = lat1 + (lat2 - lat1) * t;
  const lng = lng1 + (lng2 - lng1) * t;
  const bearingDeg = bearingDegrees({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 });

  const travelledCoords: Array<[number, number]> = coordinates.slice(0, segIdx + 1);
  travelledCoords.push([lng, lat]);

  const completedStopIds = stops.filter((s) => clamped >= s.distanceMeters - 12).map((s) => s.id);
  const activeStop = stops.find((s) => !completedStopIds.includes(s.id)) ?? stops[stops.length - 1] ?? null;

  return {
    lat,
    lng,
    bearingDeg,
    progressMeters: clamped,
    progressPct: Math.round((clamped / totalMeters) * 100),
    distanceRemainingMeters: Math.max(0, Math.round(totalMeters - clamped)),
    travelledCoords,
    completedStopIds,
    activeStop,
  };
}

/** Projects an arbitrary GPS coordinate onto the closest segment of the GeoJSON LineString route. */
export function projectLatLngOntoRoute(
  profile: RouteProfile,
  lat: number,
  lng: number,
): { progressMeters: number; snappedLat: number; snappedLng: number; deviationMeters: number } {
  const { coordinates, cumulativeMeters } = profile;
  let bestDistMeters = Infinity;
  let bestProgressMeters = 0;
  let bestLat = coordinates[0][1];
  let bestLng = coordinates[0][0];

  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i < coordinates.length - 1; i++) {
    const [ax, ay] = coordinates[i];
    const [bx, by] = coordinates[i + 1];
    const dx = (bx - ax) * cosLat;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-12) {
      t = (((lng - ax) * cosLat) * dx + (lat - ay) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const projLng = ax + (bx - ax) * t;
    const projLat = ay + (by - ay) * t;
    const dist = haversineMeters({ lat, lng }, { lat: projLat, lng: projLng });
    if (dist < bestDistMeters) {
      bestDistMeters = dist;
      bestLat = projLat;
      bestLng = projLng;
      const segLen = (cumulativeMeters[i + 1] ?? cumulativeMeters[i]) - cumulativeMeters[i];
      bestProgressMeters = cumulativeMeters[i] + segLen * t;
    }
  }

  return {
    progressMeters: bestProgressMeters,
    snappedLat: bestLat,
    snappedLng: bestLng,
    deviationMeters: Math.round(bestDistMeters),
  };
}

/** Maps PickupSnapshot + progress onto the 5 V2.1 TripPhase states cleanly. */
export function deriveTripPhase(snapshot: PickupSnapshot, progressPct: number, completedManually = false): TripPhase {
  if (completedManually || progressPct >= 99) return 'COMPLETED';
  if (snapshot.pickupStatus === 'ARRIVED' || snapshot.confirmedArrivalAt) return 'ARRIVED';
  if (snapshot.pickupStatus === 'NOT_STARTED' && !snapshot.lastReportedLocation) return 'BOARDING';
  if ((snapshot.etaMinutes !== null && snapshot.etaMinutes <= 5) || progressPct >= 70) return 'APPROACHING';
  return 'CRUISING';
}
