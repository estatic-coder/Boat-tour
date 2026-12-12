import type { TourCategory, WeatherForecast } from '@excursions/shared-types';

export type WeatherFixtureKey = 'CLEAR_KERALA' | 'SEVERE_ALLEPPEY_SQUALL' | 'MUNNAR_MIST_MODERATE';

export const WEATHER_FIXTURES: Record<WeatherFixtureKey, Omit<WeatherForecast, 'locationName' | 'timestamp'>> = {
  CLEAR_KERALA: {
    source: 'FIXTURE',
    rainMmPerHr: 0.4,
    windSpeedKnots: 7,
    waveHeightMeters: 0.4,
    thunderstormRisk: false,
    visibilityKm: 12,
    temperatureC: 29,
    summary: 'Calm coastal breeze and clear visibility',
  },
  SEVERE_ALLEPPEY_SQUALL: {
    source: 'FIXTURE',
    rainMmPerHr: 28.5,
    windSpeedKnots: 29,
    waveHeightMeters: 2.3,
    thunderstormRisk: true,
    visibilityKm: 1.8,
    temperatureC: 25,
    summary: 'Heavy monsoon squall, 29 kt gusts, 2.3 m coastal swell & lightning cells',
  },
  MUNNAR_MIST_MODERATE: {
    source: 'FIXTURE',
    rainMmPerHr: 7.5,
    windSpeedKnots: 21,
    waveHeightMeters: null,
    thunderstormRisk: false,
    visibilityKm: 2.4,
    temperatureC: 19,
    summary: 'Intermittent hill drizzle and moderate ridge gusts',
  },
};

export async function fetchWeatherForecast(params: {
  locationName: string;
  lat: number;
  lng: number;
  category: TourCategory;
  timeIso: string;
  injectedFixture?: WeatherFixtureKey;
}): Promise<WeatherForecast> {
  if (params.injectedFixture) {
    return {
      ...WEATHER_FIXTURES[params.injectedFixture],
      locationName: params.locationName,
      timestamp: params.timeIso,
    };
  }

  const mode = process.env.WEATHER_MODE ?? 'open_meteo_with_fixture_fallback';
  if (mode === 'fixtures_only') {
    const key: WeatherFixtureKey = params.locationName.toLowerCase().includes('munnar')
      ? 'MUNNAR_MIST_MODERATE'
      : 'CLEAR_KERALA';
    return { ...WEATHER_FIXTURES[key], locationName: params.locationName, timestamp: params.timeIso };
  }

  try {
    const forecastBase = process.env.OPEN_METEO_FORECAST_URL ?? 'https://api.open-meteo.com/v1/forecast';
    const forecastUrl = `${forecastBase}?latitude=${params.lat}&longitude=${params.lng}&current=temperature_2m,precipitation,wind_speed_10m,weather_code,visibility&wind_speed_unit=kn`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(forecastUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        weather_code?: number;
        visibility?: number;
      };
    };

    let waveHeightMeters: number | null = null;
    if (params.category === 'BOAT') {
      try {
        const marineBase = process.env.OPEN_METEO_MARINE_URL ?? 'https://marine-api.open-meteo.com/v1/marine';
        const mRes = await fetch(`${marineBase}?latitude=${params.lat}&longitude=${params.lng}&current=wave_height`, {
          signal: AbortSignal.timeout(2500),
        });
        if (mRes.ok) {
          const mJson = (await mRes.json()) as { current?: { wave_height?: number } };
          waveHeightMeters = mJson.current?.wave_height ?? 0.5;
        }
      } catch {
        waveHeightMeters = 0.5;
      }
    }

    const code = data.current?.weather_code ?? 0;
    return {
      source: 'OPEN_METEO',
      locationName: params.locationName,
      timestamp: params.timeIso,
      rainMmPerHr: Number(data.current?.precipitation ?? 0),
      windSpeedKnots: Number(data.current?.wind_speed_10m ?? 6),
      waveHeightMeters,
      thunderstormRisk: code >= 95,
      visibilityKm: Number(((data.current?.visibility ?? 10000) / 1000).toFixed(1)),
      temperatureC: Number(data.current?.temperature_2m ?? 28),
      summary: `Live Open-Meteo telemetry (WMO code ${code})`,
    };
  } catch {
    const key: WeatherFixtureKey = params.locationName.toLowerCase().includes('munnar')
      ? 'MUNNAR_MIST_MODERATE'
      : 'CLEAR_KERALA';
    return { ...WEATHER_FIXTURES[key], locationName: params.locationName, timestamp: params.timeIso };
  }
}
