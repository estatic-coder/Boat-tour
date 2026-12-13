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
      connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })),
    };

    const approve = await svc.overrideDecision('dec-1', 'APPROVE_CANCEL', 'Manual safety call', DEMO_IDS.users.adminPriya);
    expect(approve).toMatchObject({ decisionId: 'dec-1', action: 'APPROVE_CANCEL' });
    expect(svc.cancelDepartureIdempotent).toHaveBeenCalledTimes(1);

    const keep = await svc.overrideDecision('dec-1', 'KEEP_ACTIVE', 'Mist cleared locally', DEMO_IDS.users.adminPriya);
    expect(keep).toMatchObject({ decisionId: 'dec-1', action: 'KEEP_ACTIVE' });
    expect(svc.cancelDepartureIdempotent).toHaveBeenCalledTimes(1);
    expect(queries.some((q) => q.includes('INSERT INTO audit_logs'))).toBe(true);
  });

  it('executes OpenRouter Gemini tool-calling loop and blocks premature cancellation when hard threshold is not breached', async () => {
    const prevKey = process.env.OPENROUTER_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    const prevFetch = globalThis.fetch;

    process.env.OPENROUTER_API_KEY = 'sk-or-v1-mocked-for-unit-test';
    process.env.GEMINI_MODEL = 'google/gemini-2.5-flash';

    let step = 0;
    globalThis.fetch = vi.fn(async () => {
      step += 1;
      if (step === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: [
                    { id: 'c1', function: { name: 'get_weather_forecast', arguments: JSON.stringify({ location: 'Munnar', time: 'now' }) } },
                    { id: 'c2', function: { name: 'get_departure_risk', arguments: JSON.stringify({ departureId: DEMO_IDS.departures.munnarSunrise }) } },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (step === 2) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  tool_calls: [
                    { id: 'c3', function: { name: 'cancel_departure', arguments: JSON.stringify({ departureId: DEMO_IDS.departures.munnarSunrise, reason: 'LLM attempted premature cancel' }) } },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: '{"recommendedAction":"MONITOR","confidence":0.6,"rationale":"Moderate mist, keep active for admin review."}',
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const cancelSpy = vi.fn(async () => ({ cancelled: true, alreadyCancelled: false }));
    try {
      const res = await runWeatherAgent({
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
              { ...WEATHER_FIXTURES.MUNNAR_MIST_MODERATE, locationName: 'Munnar Hills, Kerala', timestamp: new Date().toISOString() },
              true,
            ),
          cancel_departure: cancelSpy,
          find_alternative_departures: async () => ({ alternatives: [] }),
        },
      });

      expect(res.agentMode).toBe('GEMINI');
      expect(res.modelName).toBe('google/gemini-2.5-flash');
      expect(res.executedAction).toBe('NONE');
      expect(cancelSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevKey;
      if (prevModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prevModel;
    }
  });
});

describe('Weather metrics exposition (prometheus gauges)', () => {
  it('groups decisions by mode and action', async () => {
    const { WeatherAiService } = await import('../src/weather-ai.service.js');
    const svc = Object.create(WeatherAiService.prototype) as any;
    svc.pool = {
      query: vi.fn(async () => ({
        rows: [
          { agent_mode: 'SIMULATION', recommended_action: 'CANCEL', n: '4' },
          { agent_mode: 'SIMULATION', recommended_action: 'PROCEED', n: '9' },
        ],
      })),
    };
    const text = await svc.metricsText();
    expect(text).toContain('excursions_weather_decisions_total{mode="SIMULATION",action="CANCEL"} 4');
    expect(text).toContain('excursions_weather_decisions_total{mode="SIMULATION",action="PROCEED"} 9');
    expect(text).toContain('excursions_service_up 1');
  });
});

describe('V2 F1/F3: health levels + decision receipt chain', () => {
  const chainRow = (decisionId: string, prevHash: string, rationale: string) => ({
    decisionId,
    departureId: 'dep-1',
    agentMode: 'SIMULATION',
    riskScore: 48,
    recommendedAction: 'MONITOR',
    confidence: 0.73,
    rationale,
  });

  it('maps scores to GO/WATCH/AT_RISK levels', async () => {
    const { healthLevelForScore } = await import('../src/weather-ai.service.js');
    expect(healthLevelForScore(18)).toBe('GO');
    expect(healthLevelForScore(34)).toBe('GO');
    expect(healthLevelForScore(35)).toBe('WATCH');
    expect(healthLevelForScore(55)).toBe('WATCH');
    expect(healthLevelForScore(74)).toBe('WATCH');
    expect(healthLevelForScore(75)).toBe('AT_RISK');
    expect(healthLevelForScore(88)).toBe('AT_RISK');
  });

  it('receipt recomputes hash and flags tampered rationale', async () => {
    const { WeatherAiService, computeChainHash } = await import('../src/weather-ai.service.js');
    const canonical = chainRow('dec-r', 'GENESIS', 'Rain building offshore.');
    const hash = computeChainHash('GENESIS', canonical);
    const dbRow = (rationale: string) => ({
      id: 'dec-r',
      departure_id: 'dep-1',
      agent_mode: 'SIMULATION',
      model_name: 'scripted-simulation',
      recommended_action: 'MONITOR',
      executed_action: 'NONE',
      admin_override_action: null,
      confidence: 0.73,
      rationale,
      risk_evaluation: { riskScore: 48 },
      prev_hash: 'GENESIS',
      hash,
      created_at: new Date('2026-12-12T10:00:00Z'),
    });
    const makeSvc = (row: ReturnType<typeof dbRow>) => {
      const svc = Object.create(WeatherAiService.prototype) as any;
      svc.pool = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM bookings')) return { rows: [{ '?column?': 1 }] };
          if (sql.includes('ORDER BY created_at DESC, id DESC')) return { rows: [] };
          return { rows: [row] };
        }),
      };
      return svc;
    };
    const ok = await makeSvc(dbRow('Rain building offshore.')).getDecisionReceipt('dec-r', { userId: 'u1', role: 'TOURIST' });
    expect(ok.chainValid).toBe(true);
    expect(ok.hash).toBe(hash);
    expect(ok.decisionAction).toBe('RECOMMENDED');
    const bad = await makeSvc(dbRow('Tampered rationale.')).getDecisionReceipt('dec-r', { userId: 'u1', role: 'TOURIST' });
    expect(bad.chainValid).toBe(false);
  });

  it('verifyChain detects the first broken link', async () => {
    const { WeatherAiService, computeChainHash } = await import('../src/weather-ai.service.js');
    const r1 = chainRow('dec-1', 'GENESIS', 'First decision.');
    const h1 = computeChainHash('GENESIS', r1);
    const r2 = chainRow('dec-2', h1, 'Second decision.');
    const h2 = computeChainHash(h1, r2);
    const toDb = (c: ReturnType<typeof chainRow>, prevHash: string, hash: string, rationale: string) => ({
      id: c.decisionId,
      departure_id: 'dep-1',
      agent_mode: 'SIMULATION',
      recommended_action: 'MONITOR',
      confidence: 0.73,
      rationale,
      risk_evaluation: { riskScore: 48 },
      prev_hash: prevHash,
      hash,
    });
    const svc = Object.create(WeatherAiService.prototype) as any;
    svc.pool = {
      query: vi.fn(async () => ({
        rows: [toDb(r1, 'GENESIS', h1, 'First decision.'), toDb(r2, h1, h2, 'Tampered second rationale.')],
      })),
    };
    const res = await svc.verifyDecisionChain();
    expect(res.valid).toBe(false);
    expect(res.brokenAtDecisionId).toBe('dec-2');
  });
});

describe('V2 F5 concierge (read-only, SIMULATION fallback)', () => {
  it('parses filters and grounds answers in read-only tools without keys', async () => {
    const prevO = process.env.OPENROUTER_API_KEY;
    const prevG = process.env.GEMINI_API_KEY;
    const prevF = globalThis.fetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const { WeatherAiService } = await import('../src/weather-ai.service.js');
    const svc = Object.create(WeatherAiService.prototype) as any;
    svc.getDepartureHealth = vi.fn(async () => ({ score: 18, level: 'GO', source: 'LIVE' }));
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ tours: [{ id: 't1', title: 'Alleppey Boat', priceInr: 1200, departures: [{ id: 'd1' }] }] }), { status: 200 }),
    ) as any;
    try {
      const res = await svc.conciergeQuery({ query: 'Boat tour in English under 2000 rupees' });
      expect(res.agentMode).toBe('SIMULATION');
      expect(res.structuredFilters).toMatchObject({ category: 'BOAT', language: 'en', maxPriceInr: 2000 });
      expect(res.recommendedTours).toHaveLength(1);
      expect(res.toolCalls.map((t: any) => t.tool)).toEqual(['search_tours', 'get_health_score']);
      expect(res.explanation).toContain('Read-only search');
    } finally {
      if (prevO === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = prevO;
      if (prevG === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevG;
      globalThis.fetch = prevF;
    }
  });
});
