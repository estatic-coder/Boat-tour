import { RISK_CONFIG, type TourCategory } from './thresholds.js';

export interface Forecast {
  at: string;
  rainMmPerHr: number;
  windKnots: number;
  waveHeightM: number | null;
  thunderstorm: boolean;
  visibilityKm: number;
  temperatureC: number;
}
export interface Departure {
  id: string;
  tourId: string;
  category: TourCategory;
  lat: number;
  lng: number;
  startsAt: Date;
}
export type Source = 'FIXTURE' | 'LIVE';
type Level = 'GO' | 'WATCH' | 'AT_RISK';

// Preserve the existing weather engine's point weights and threshold bands.
export function risk(category: TourCategory, f: Forecast) {
  const c = RISK_CONFIG[category];
  const factors = [{ key: 'base', label: 'Base score', value: 10, contribution: 10 }];
  const breaches: string[] = [];
  let hardBreach = false;
  function add(
    key: string,
    name: string,
    value: number,
    unit: string,
    limit: number,
    points: number,
    monitor?: number,
    softPoints = 0,
    low = false,
  ) {
    const crosses = (n: number) => (low ? value <= n : value >= n);
    const hard = crosses(limit);
    const soft = monitor !== undefined && crosses(monitor);
    if (hard || soft) breaches.push(key);
    hardBreach ||= hard;
    const label = [
      name + ' ' + value + unit,
      monitor === undefined ? '' : 'watch ' + monitor + unit,
      'hard ' + (low ? '≤' : '≥') + limit + unit,
      hard ? 'hard breach' : soft ? 'watch' : '',
    ]
      .filter(Boolean)
      .join(', ');
    factors.push({ key, label, value, contribution: hard ? points : soft ? softPoints : 0 });
  }
  add('rain', 'Rain', f.rainMmPerHr, ' mm/h', c.hardRainMmPerHr, 45, c.softRainMmPerHr, 22);
  add('wind', 'Wind', f.windKnots, ' kt', c.hardWindKnots, 35, c.softWindKnots, 18);
  if (c.hardWaveMeters !== undefined) {
    if (f.waveHeightM === null) throw new Error('MARINE_DATA_REQUIRED');
    add('wave', 'Waves', f.waveHeightM, ' m', c.hardWaveMeters, 35);
  }
  if (c.hardThunderstorm) add('thunderstorm', 'Thunderstorm indicator', Number(f.thunderstorm), '', 1, 40);
  if (c.hardMinVisibilityKm !== undefined)
    add(
      'visibility',
      'Visibility',
      f.visibilityKm,
      ' km',
      c.hardMinVisibilityKm,
      30,
      c.hardMinVisibilityKm * 2.5,
      16,
      true,
    );
  if (c.hardHeatC !== undefined) add('heat', 'Temperature', f.temperatureC, ' °C', c.hardHeatC, 30);
  const score = Math.min(
    100,
    factors.reduce((sum, v) => sum + v.contribution, 0),
  );
  const level: Level = hardBreach ? 'AT_RISK' : breaches.length ? 'WATCH' : 'GO';
  return { score, level, factors, breaches, hardBreach };
}

export function health(d: Departure, forecast: { hours: Forecast[]; source: Source }, now: Date) {
  const { hours, source } = forecast;
  if (hours.length !== 48) throw new Error('INCOMPLETE_FORECAST');
  const departureHour = hours.findIndex(
    (h) => Date.parse(h.at) <= d.startsAt.getTime() && d.startsAt.getTime() < Date.parse(h.at) + 3600000,
  );
  if (departureHour < 0) throw new Error('OUTSIDE_WINDOW');
  const { score, level, factors } = risk(d.category, hours[departureHour]);
  const outlook48h = hours.map((f) => ({
    at: f.at,
    rainMmPerHr: f.rainMmPerHr,
    windKnots: f.windKnots,
    waveHeightM: f.waveHeightM,
    riskScore: risk(d.category, f).score,
  }));
  return {
    departureId: d.id,
    tourId: d.tourId,
    score,
    level,
    factors,
    source,
    forecastWindowHours: 48,
    outlook48h,
    computedAt: now.toISOString(),
  };
}
export type Health = ReturnType<typeof health>;
