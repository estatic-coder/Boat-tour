/** Pure route-interpolation helpers for the GPS pickup simulator. No I/O. */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteWaypoint extends LatLng {
  label: string;
}

const EARTH_RADIUS_M = 6371000;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Initial bearing from a to b in degrees [0, 360). */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export function routeLengthM(waypoints: RouteWaypoint[]): number {
  let total = 0;
  for (let i = 1; i < waypoints.length; i += 1) total += haversineM(waypoints[i - 1], waypoints[i]);
  return total;
}

export interface InterpolatedPoint {
  lat: number;
  lng: number;
  headingDeg: number;
  segmentIndex: number;
  /** Fraction along the whole route [0, 1] (clamped). */
  fraction: number;
  /** Metres travelled from route start (clamped to total length). */
  distanceM: number;
  totalLengthM: number;
}

/**
 * Point at `fraction` of total route length (linear interpolation within the
 * containing segment). Fractions outside [0,1] are clamped.
 */
export function interpolateRoute(waypoints: RouteWaypoint[], fraction: number): InterpolatedPoint {
  if (waypoints.length < 2) throw new Error('route needs at least 2 waypoints');
  const total = routeLengthM(waypoints);
  const clamped = Math.min(1, Math.max(0, fraction));
  const target = clamped * total;
  let walked = 0;
  for (let i = 1; i < waypoints.length; i += 1) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const segLen = haversineM(a, b);
    if (target <= walked + segLen || i === waypoints.length - 1) {
      const segFrac = segLen === 0 ? 0 : Math.min(1, Math.max(0, (target - walked) / segLen));
      return {
        lat: a.lat + (b.lat - a.lat) * segFrac,
        lng: a.lng + (b.lng - a.lng) * segFrac,
        headingDeg: (bearingDeg(a, b) + 360) % 360,
        segmentIndex: i - 1,
        fraction: clamped,
        distanceM: target,
        totalLengthM: total,
      };
    }
    walked += segLen;
  }
  const last = waypoints[waypoints.length - 1];
  const prev = waypoints[waypoints.length - 2];
  return {
    lat: last.lat,
    lng: last.lng,
    headingDeg: (bearingDeg(prev, last) + 360) % 360,
    segmentIndex: waypoints.length - 2,
    fraction: clamped,
    distanceM: total,
    totalLengthM: total,
  };
}

/** Minimum distance (m) from a point to the route polyline (segments). */
export function distanceToRouteM(point: LatLng, waypoints: RouteWaypoint[]): number {
  if (waypoints.length === 0) return Number.POSITIVE_INFINITY;
  if (waypoints.length === 1) return haversineM(point, waypoints[0]);
  const kx = Math.cos(((point.lat * Math.PI) / 180)) * 111320;
  const ky = 110540;
  const px = point.lng * kx;
  const py = point.lat * ky;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < waypoints.length; i += 1) {
    const ax = waypoints[i - 1].lng * kx;
    const ay = waypoints[i - 1].lat * ky;
    const bx = waypoints[i].lng * kx;
    const by = waypoints[i].lat * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    best = Math.min(best, Math.hypot(px - cx, py - cy));
  }
  return best;
}

/** ETA in whole minutes from remaining distance at a constant speed. */
export function etaMinutes(remainingM: number, speedKmh: number): number {
  if (remainingM <= 0) return 0;
  if (speedKmh <= 0) return 0;
  return Math.max(1, Math.ceil(remainingM / ((speedKmh * 1000) / 60)));
}
