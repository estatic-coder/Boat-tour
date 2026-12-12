import { describe, expect, it } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { evaluateDeterministicRisk } from '../src/risk-engine.js';
import { WEATHER_FIXTURES } from '../src/weather-provider.js';
import { runWeatherAgent } from '../src/ai-agent.js';

describe('Slice 3: Deterministic Risk Engine & Weather AI Agent (SIMULATION)', () => {
  it('breaches BOAT hard thresholds on severe Alleppey squall and auto-cancels when policy permits', async () => {
    let cancelCalled = 0;
    const result = await runWeatherAgent({
      departureId: DEMO_IDS.departures.alleppeyMorning,
      locationName: 'Alleppey Backwaters, Kerala',
      startsAtIso: new Date().toISOString(),
      policyAutoCancel: true,
      tools: {
        get_weather_forecast: async () => ({
          ...WEATHER_FIXTURES.SEVERE_ALLEPPEY_SQUALL,
          locationName: 'Alleppey Backwaters, Kerala',
          timestamp: new Date().toISOString(),
        }),
        get_departure_risk: async ({ departureId }) =>
          evaluateDeterministicRisk(
            departureId,
            'BOAT',
            {
              ...WEATHER_FIXTURES.SEVERE_ALLEPPEY_SQUALL,
              locationName: 'Alleppey Backwaters, Kerala',
              timestamp: new Date().toISOString(),
            },
            true,
          ),
        cancel_departure: async () => {
          cancelCalled += 1;
          return { cancelled: true, alreadyCancelled: cancelCalled > 1 };
        },
        find_alternative_departures: async () => ({ alternatives: [] }),
      },
    });

    expect(result.agentMode).toBe('SIMULATION');
    expect(result.recommendedAction).toBe('CANCEL');
    expect(result.executedAction).toBe('CANCELLED');
    expect(cancelCalled).toBe(1);
    expect(result.toolTrace.map((t) => t.tool)).toEqual([
      'get_weather_forecast',
      'get_departure_risk',
      'cancel_departure',
    ]);
  });

  it('stays recommend-only on moderate Munnar mist and on policyAutoCancel=false', async () => {
    let cancelCalled = 0;
    const result = await runWeatherAgent({
      departureId: DEMO_IDS.departures.munnarSunrise,
      locationName: 'Munnar Hills, Kerala',
      startsAtIso: new Date().toISOString(),
      policyAutoCancel: true,
      tools: {
        get_weather_forecast: async () => ({
          ...WEATHER_FIXTURES.MUNNAR_MIST_MODERATE,
          locationName: 'Munnar Hills, Kerala',
          timestamp: new Date().toISOString(),
        }),
        get_departure_risk: async ({ departureId }) =>
          evaluateDeterministicRisk(
            departureId,
            'HIKE',
            {
              ...WEATHER_FIXTURES.MUNNAR_MIST_MODERATE,
              locationName: 'Munnar Hills, Kerala',
              timestamp: new Date().toISOString(),
            },
            true,
          ),
        cancel_departure: async () => {
          cancelCalled += 1;
          return { cancelled: true, alreadyCancelled: false };
        },
        find_alternative_departures: async () => ({ alternatives: [] }),
      },
    });

    expect(result.recommendedAction).toBe('MONITOR');
    expect(result.executedAction).toBe('NONE');
    expect(result.confidence).toBeLessThan(0.7);
    expect(cancelCalled).toBe(0);

    const policyBlocked = await runWeatherAgent({
      departureId: DEMO_IDS.departures.alleppeyMorning,
      locationName: 'Alleppey Backwaters, Kerala',
      startsAtIso: new Date().toISOString(),
      policyAutoCancel: false,
      tools: {
        get_weather_forecast: async () => ({
          ...WEATHER_FIXTURES.SEVERE_ALLEPPEY_SQUALL,
          locationName: 'Alleppey Backwaters, Kerala',
          timestamp: new Date().toISOString(),
        }),
        get_departure_risk: async ({ departureId }) =>
          evaluateDeterministicRisk(
            departureId,
            'BOAT',
            {
              ...WEATHER_FIXTURES.SEVERE_ALLEPPEY_SQUALL,
              locationName: 'Alleppey Backwaters, Kerala',
              timestamp: new Date().toISOString(),
            },
            false,
          ),
        cancel_departure: async () => {
          cancelCalled += 1;
          return { cancelled: true, alreadyCancelled: false };
        },
        find_alternative_departures: async () => ({ alternatives: [] }),
      },
    });

    expect(policyBlocked.recommendedAction).toBe('CANCEL');
    expect(policyBlocked.executedAction).toBe('NONE');
    expect(cancelCalled).toBe(0);
  });
});
