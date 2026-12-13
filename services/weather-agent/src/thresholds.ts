export type TourCategory = 'BOAT' | 'HIKE' | 'CITY_WALK';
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
