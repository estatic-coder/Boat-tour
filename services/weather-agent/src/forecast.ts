import { z } from 'zod';
import type { Departure, Forecast, Source } from './risk.js';
const hour = 3600000;
export type Scenario = 'CLEAR' | 'ROUGH_SEA' | 'RAIN' | 'HIGH_WIND';
export function fixture(d: Departure, start: number, scenario?: Scenario) {
  return Array.from({ length: 48 }, (_, i): Forecast => {
    const mist = !scenario && d.category === 'HIKE';
    return {
      at: new Date(start + i * hour).toISOString(),
      rainMmPerHr: scenario === 'RAIN' ? 28.5 : mist ? 7.5 : 0.4,
      windKnots: scenario === 'HIGH_WIND' ? 40 : mist ? 21 : 7,
      waveHeightM: d.category === 'BOAT' ? (scenario === 'ROUGH_SEA' ? 2.3 : 0.4) : null,
      visibilityKm: mist ? 2.4 : 12,
      temperatureC: mist ? 19 : 29,
      thunderstorm: false,
    };
  });
}
const measurement = z.number().finite();
const physical = measurement.nonnegative();
const series = z.object({ hourly: z.record(z.array(measurement.nullable())) });
export async function forecast(
  d: Departure,
  now: Date,
  load: typeof fetch = fetch,
  scenario?: Scenario,
): Promise<{ source: Source; hours: Forecast[] }> {
  const current = Math.floor(now.getTime() / hour) * hour;
  const departure = Math.floor(d.startsAt.getTime() / hour) * hour;
  const start = departure >= current && departure < current + 48 * hour ? current : departure;
  const fallback = () => ({ source: 'FIXTURE' as const, hours: fixture(d, start, scenario) });
  if (scenario || process.env.WEATHER_MODE === 'fixtures_only') return fallback();
  const signal = AbortSignal.timeout(3000);
  async function hourly(base: string, variables: string) {
    const url = new URL(base);
    const params = {
      latitude: String(d.lat),
      longitude: String(d.lng),
      timezone: 'UTC',
      timeformat: 'unixtime',
      hourly: variables,
      start_date: new Date(start).toISOString().slice(0, 10),
      end_date: new Date(start + 47 * hour).toISOString().slice(0, 10),
    };
    url.search = new URLSearchParams(params).toString();
    if (variables !== 'wave_height') url.searchParams.set('wind_speed_unit', 'kn');
    const result = await load(url, { signal });
    if (!result.ok) throw new Error('PROVIDER_UNAVAILABLE');
    const { hourly } = series.parse(await result.json());
    return (ts: number, key: string) => measurement.parse(hourly[key]?.[hourly.time.indexOf(ts / 1000)]);
  }
  try {
    const [weather, marine] = await Promise.all([
      hourly(
        process.env.OPEN_METEO_FORECAST_URL ?? 'https://api.open-meteo.com/v1/forecast',
        'temperature_2m,precipitation,wind_speed_10m,weather_code,visibility',
      ),
      d.category === 'BOAT'
        ? hourly(process.env.OPEN_METEO_MARINE_URL ?? 'https://marine-api.open-meteo.com/v1/marine', 'wave_height')
        : null,
    ]);
    const hours = Array.from({ length: 48 }, (_, i) => {
      const ts = start + i * hour;
      return {
        at: new Date(ts).toISOString(),
        rainMmPerHr: physical.parse(weather(ts, 'precipitation')),
        windKnots: physical.parse(weather(ts, 'wind_speed_10m')),
        waveHeightM: marine ? physical.parse(marine(ts, 'wave_height')) : null,
        thunderstorm: [95, 96, 99].includes(weather(ts, 'weather_code')),
        temperatureC: weather(ts, 'temperature_2m'),
        visibilityKm: physical.parse(weather(ts, 'visibility')) / 1000,
      };
    });
    return { source: 'LIVE', hours };
  } catch {
    return fallback();
  }
}
