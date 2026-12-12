import { describe, expect, it, vi } from 'vitest';
import { DEMO_IDS } from '@excursions/shared-types';
import { evaluateDeterministicRisk } from '../src/risk-engine.js';
import { WEATHER_FIXTURES } from '../src/weather-provider.js';
import { runWeatherAgent } from '../src/ai-agent.js';
import { WeatherAiService } from '../src/weather-ai.service.js';

describe('Slice 3: Deterministic Risk Engine, Weather AI Agent & Admin Override', () => {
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

  it('supports admin override (APPROVE_CANCEL and KEEP_ACTIVE) and prevents duplicate cancellations', async () => {
    const queries: string[] = [];
    const svc = Object.create(WeatherAiService.prototype) as any;
    svc.cancelDepartureIdempotent = vi.fn(async () => ({ cancelled: true, alreadyCancelled: false }));
    svc.pool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM ai_decisions WHERE id')) {
          return { rows: [{ id: 'dec-1', departure_id: DEMO_IDS.departures.munnarSunrise }] };
        }
        return { rows: [] };
      }),
    };

    const approve = await svc.overrideDecision('dec-1', 'APPROVE_CANCEL', 'Manual safety call', DEMO_IDS.users.adminPriya);
    expect(approve).toMatchObject({ decisionId: 'dec-1', action: 'APPROVE_CANCEL' });
    expect(svc.cancelDepartureIdempotent).toHaveBeenCalledTimes(1);

    const keep = await svc.overrideDecision('dec-1', 'KEEP_ACTIVE', 'Mist cleared locally', DEMO_IDS.users.adminPriya);
    expect(keep).toMatchObject({ decisionId: 'dec-1', action: 'KEEP_ACTIVE' });
    expect(svc.cancelDepartureIdempotent).toHaveBeenCalledTimes(1);
    expect(queries.some((q) => q.includes('INSERT INTO audit_logs'))).toBe(true);
  });
});
