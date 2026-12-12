export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface WalkEstimate {
  distanceMeters: number;
  walkingMinutes: number;
  leaveInMinutes: number;
  verdict: 'COMFORTABLE' | 'LEAVE_NOW' | 'RUSH';
  message: string;
}

const EARTH_RADIUS_M = 6_371_000;
const WALKING_METERS_PER_MIN = 75; // ~4.5 km/h casual pace

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * Pure on-device walking advisory for F4 ("Can I make it?").
 * Coordinates remain strictly in browser memory and are never transmitted.
 */
export function computeOnDeviceWalkEstimate(
  userPoint: GeoPoint,
  pickupPoint: GeoPoint,
  shuttleEtaMinutes: number | null,
): WalkEstimate {
  const distanceMeters = haversineMeters(userPoint, pickupPoint);
  const walkingMinutes = Math.max(1, Math.ceil(distanceMeters / WALKING_METERS_PER_MIN));
  const targetWindow = shuttleEtaMinutes ?? 12;
  const buffer = targetWindow - walkingMinutes;

  if (buffer >= 4) {
    return {
      distanceMeters,
      walkingMinutes,
      leaveInMinutes: buffer - 2,
      verdict: 'COMFORTABLE',
      message: `Leave in ${buffer - 2} min (${distanceMeters}m walk · ~${walkingMinutes} min on foot).`,
    };
  }
  if (buffer >= 0) {
    return {
      distanceMeters,
      walkingMinutes,
      leaveInMinutes: 0,
      verdict: 'LEAVE_NOW',
      message: `Leave now — you have a ${distanceMeters}m walk (~${walkingMinutes} min) to catch the shuttle.`,
    };
  }
  return {
    distanceMeters,
    walkingMinutes,
    leaveInMinutes: 0,
    verdict: 'RUSH',
    message: `Walking (~${walkingMinutes} min, ${distanceMeters}m) is tight vs shuttle ETA (${targetWindow} min).`,
  };
}
