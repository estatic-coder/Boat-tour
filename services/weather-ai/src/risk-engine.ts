import type { RiskEvaluation, TourCategory, WeatherForecast } from '@excursions/shared-types';

export interface TourRiskThresholds {
  hardRainMmPerHr: number;
  softRainMmPerHr: number;
  hardWindKnots: number;
  softWindKnots: number;
  hardWaveMeters?: number;
  hardThunderstorm: boolean;
  hardMinVisibilityKm?: number;
  hardHeatC?: number;
}

export const RISK_CONFIG: Record<TourCategory, TourRiskThresholds> = {
  BOAT: {
    hardRainMmPerHr: 18,
    softRainMmPerHr: 8,
    hardWindKnots: 25,
    softWindKnots: 16,
    hardWaveMeters: 1.8,
    hardThunderstorm: true,
  },
  HIKE: {
    hardRainMmPerHr: 15,
    softRainMmPerHr: 7,
    hardWindKnots: 30,
    softWindKnots: 20,
    hardThunderstorm: true,
    hardMinVisibilityKm: 1.2,
  },
  CITY_WALK: {
    hardRainMmPerHr: 22,
    softRainMmPerHr: 10,
    hardWindKnots: 35,
    softWindKnots: 22,
    hardThunderstorm: true,
    hardHeatC: 41,
  },
};

export function evaluateDeterministicRisk(
  departureId: string,
  category: TourCategory,
  forecast: WeatherForecast,
  policyAutoCancel = true,
): RiskEvaluation {
  const cfg = RISK_CONFIG[category];
  const breachedRules: string[] = [];
  let score = 10;

  if (forecast.rainMmPerHr >= cfg.hardRainMmPerHr) {
    breachedRules.push(`HARD_RAIN (${forecast.rainMmPerHr} >= ${cfg.hardRainMmPerHr} mm/h)`);
    score += 45;
  } else if (forecast.rainMmPerHr >= cfg.softRainMmPerHr) {
    breachedRules.push(`SOFT_RAIN (${forecast.rainMmPerHr} >= ${cfg.softRainMmPerHr} mm/h)`);
    score += 22;
  }

  if (forecast.windSpeedKnots >= cfg.hardWindKnots) {
    breachedRules.push(`HARD_WIND (${forecast.windSpeedKnots} >= ${cfg.hardWindKnots} kt)`);
    score += 35;
  } else if (forecast.windSpeedKnots >= cfg.softWindKnots) {
    breachedRules.push(`SOFT_WIND (${forecast.windSpeedKnots} >= ${cfg.softWindKnots} kt)`);
    score += 18;
  }

  if (cfg.hardWaveMeters !== undefined && forecast.waveHeightMeters !== null && forecast.waveHeightMeters >= cfg.hardWaveMeters) {
    breachedRules.push(`HARD_MARINE_SWELL (${forecast.waveHeightMeters} >= ${cfg.hardWaveMeters} m)`);
    score += 35;
  }

  if (cfg.hardThunderstorm && forecast.thunderstormRisk) {
    breachedRules.push('HARD_THUNDERSTORM_ALERT');
    score += 40;
  }

  if (cfg.hardMinVisibilityKm !== undefined && forecast.visibilityKm <= cfg.hardMinVisibilityKm) {
    breachedRules.push(`HARD_LOW_VISIBILITY (${forecast.visibilityKm} <= ${cfg.hardMinVisibilityKm} km)`);
    score += 30;
  } else if (cfg.hardMinVisibilityKm !== undefined && forecast.visibilityKm <= cfg.hardMinVisibilityKm * 2.5) {
    breachedRules.push(`SOFT_REDUCED_VISIBILITY (${forecast.visibilityKm} km)`);
    score += 16;
  }

  if (cfg.hardHeatC !== undefined && forecast.temperatureC >= cfg.hardHeatC) {
    breachedRules.push(`HARD_EXTREME_HEAT (${forecast.temperatureC} >= ${cfg.hardHeatC} C)`);
    score += 30;
  }

  const hardThresholdBreached = breachedRules.some((r) => r.startsWith('HARD_'));
  const riskScore = Math.min(100, score);
  const riskLevel: RiskEvaluation['riskLevel'] =
    riskScore >= 80 ? 'CRITICAL' : riskScore >= 60 ? 'HIGH' : riskScore >= 35 ? 'MODERATE' : 'LOW';

  return {
    departureId,
    category,
    riskScore,
    riskLevel,
    hardThresholdBreached,
    policyAutoCancel,
    breachedRules,
    forecast,
  };
}
