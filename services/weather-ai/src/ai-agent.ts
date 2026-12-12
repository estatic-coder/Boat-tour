import { z } from 'zod';
import type { RiskEvaluation, WeatherForecast } from '@excursions/shared-types';

export interface AgentToolContext {
  get_weather_forecast: (args: { location: string; time: string }) => Promise<WeatherForecast>;
  get_departure_risk: (args: { departureId: string }) => Promise<RiskEvaluation>;
  cancel_departure: (args: { departureId: string; reason: string }) => Promise<{ cancelled: boolean; alreadyCancelled: boolean }>;
  find_alternative_departures: (args: { bookingId: string }) => Promise<Record<string, unknown>>;
}

export interface AgentDecisionOutput {
  agentMode: 'GEMINI' | 'SIMULATION';
  modelName: string;
  recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL';
  executedAction: 'NONE' | 'CANCELLED';
  confidence: number;
  rationale: string;
  toolTrace: Array<{ tool: string; input: Record<string, unknown>; output: Record<string, unknown> }>;
  weatherSnapshot: WeatherForecast | null;
  riskEvaluation: RiskEvaluation | null;
}

const AgentJsonSchema = z.object({
  recommendedAction: z.enum(['PROCEED', 'MONITOR', 'CANCEL']),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(5),
});

export async function runWeatherAgent(params: {
  departureId: string;
  locationName: string;
  startsAtIso: string;
  policyAutoCancel: boolean;
  confidenceThreshold?: number;
  tools: AgentToolContext;
}): Promise<AgentDecisionOutput> {
  const trace: AgentDecisionOutput['toolTrace'] = [];
  const minConf = params.confidenceThreshold ?? 0.7;

  const openRouterKey =
    process.env.OPENROUTER_API_KEY ||
    (process.env.GEMINI_API_KEY?.startsWith('sk-or-') ? process.env.GEMINI_API_KEY : '');
  const googleKey =
    process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('sk-or-')
      ? process.env.GEMINI_API_KEY
      : '';
  const modelName = process.env.GEMINI_MODEL || 'google/gemini-2.5-flash';

  if (openRouterKey) {
    try {
      return await runOpenRouterGeminiLoop({
        ...params,
        apiKey: openRouterKey,
        modelName,
        minConf,
        trace,
      });
    } catch (err) {
      trace.push({
        tool: 'agent_provider_fallback',
        input: { provider: 'openrouter', modelName },
        output: { reason: err instanceof Error ? err.message : String(err), fallback: 'SIMULATION' },
      });
    }
  } else if (googleKey) {
    try {
      return await runGoogleGeminiLoop({
        ...params,
        apiKey: googleKey,
        modelName: modelName.replace(/^google\//, ''),
        minConf,
        trace,
      });
    } catch (err) {
      trace.push({
        tool: 'agent_provider_fallback',
        input: { provider: 'google_ai', modelName },
        output: { reason: err instanceof Error ? err.message : String(err), fallback: 'SIMULATION' },
      });
    }
  }

  return runDeterministicSimulation({ ...params, minConf, trace });
}

async function runDeterministicSimulation(params: {
  departureId: string;
  locationName: string;
  startsAtIso: string;
  policyAutoCancel: boolean;
  minConf: number;
  tools: AgentToolContext;
  trace: AgentDecisionOutput['toolTrace'];
}): Promise<AgentDecisionOutput> {
  const fcInput = { location: params.locationName, time: params.startsAtIso };
  const forecast = await params.tools.get_weather_forecast(fcInput);
  params.trace.push({ tool: 'get_weather_forecast', input: fcInput, output: forecast as unknown as Record<string, unknown> });

  const riskInput = { departureId: params.departureId };
  const risk = await params.tools.get_departure_risk(riskInput);
  params.trace.push({ tool: 'get_departure_risk', input: riskInput, output: risk as unknown as Record<string, unknown> });

  let recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL' = 'PROCEED';
  let executedAction: 'NONE' | 'CANCELLED' = 'NONE';
  let confidence = 0.92;
  let rationale = `SIMULATION: Conditions within safe operating bounds (riskScore=${risk.riskScore}/100).`;

  if (risk.hardThresholdBreached) {
    recommendedAction = 'CANCEL';
    confidence = 0.94;
    if (params.policyAutoCancel && confidence >= params.minConf) {
      const cancelInput = {
        departureId: params.departureId,
        reason: `Automated safety cancellation: ${risk.breachedRules.join(', ')}`,
      };
      const cancelOut = await params.tools.cancel_departure(cancelInput);
      params.trace.push({ tool: 'cancel_departure', input: cancelInput, output: cancelOut });
      executedAction = 'CANCELLED';
      rationale = `SIMULATION: Hard threshold breached (${risk.breachedRules.join(', ')}). Executed policy auto-cancel.`;
    } else {
      rationale = `SIMULATION: Hard threshold breached (${risk.breachedRules.join(', ')}), awaiting admin approval.`;
    }
  } else if (risk.riskScore >= 40) {
    recommendedAction = 'MONITOR';
    confidence = 0.58;
    rationale = `SIMULATION: Moderate/uncertain weather risk (${risk.riskScore}/100; ${risk.breachedRules.join(', ') || 'borderline'}). Recommend-only for admin review.`;
  }

  return {
    agentMode: 'SIMULATION',
    modelName: 'deterministic-sim-v1',
    recommendedAction,
    executedAction,
    confidence,
    rationale,
    toolTrace: params.trace,
    weatherSnapshot: forecast,
    riskEvaluation: risk,
  };
}

async function runOpenRouterGeminiLoop(params: {
  departureId: string;
  locationName: string;
  startsAtIso: string;
  policyAutoCancel: boolean;
  apiKey: string;
  modelName: string;
  minConf: number;
  tools: AgentToolContext;
  trace: AgentDecisionOutput['toolTrace'];
}): Promise<AgentDecisionOutput> {
  const toolDefs = [
    {
      type: 'function',
      function: {
        name: 'get_weather_forecast',
        description: 'Fetch weather and marine forecast for tour location and departure time.',
        parameters: {
          type: 'object',
          properties: { location: { type: 'string' }, time: { type: 'string' } },
          required: ['location', 'time'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'get_departure_risk',
        description: 'Compute deterministic safety risk score and breached thresholds for departureId.',
        parameters: {
          type: 'object',
          properties: { departureId: { type: 'string' } },
          required: ['departureId'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'cancel_departure',
        description: 'Cancel departure ONLY when hard threshold is breached and policyAutoCancel is true.',
        parameters: {
          type: 'object',
          properties: { departureId: { type: 'string' }, reason: { type: 'string' } },
          required: ['departureId', 'reason'],
        },
      },
    },
  ];

  const messages: Array<Record<string, unknown>> = [
    {
      role: 'system',
      content:
        'You are the Kerala Excursions Weather Safety Agent. Call get_weather_forecast and get_departure_risk first. Never invent measurements or override deterministic risk thresholds. Only call cancel_departure if hardThresholdBreached is true AND policyAutoCancel is true. Respond with strict JSON: {"recommendedAction":"PROCEED|MONITOR|CANCEL","confidence":0..1,"rationale":"..."}',
    },
    {
      role: 'user',
      content: `Evaluate departureId=${params.departureId}, location="${params.locationName}", startsAt="${params.startsAtIso}", policyAutoCancel=${params.policyAutoCancel}.`,
    },
  ];

  let weatherSnapshot: WeatherForecast | null = null;
  let riskEvaluation: RiskEvaluation | null = null;
  let executedAction: 'NONE' | 'CANCELLED' = 'NONE';

  for (let step = 0; step < 5; step++) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: params.modelName, messages, tools: toolDefs, temperature: 0.1 }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}`);
    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('Empty OpenRouter response');
    messages.push(msg as Record<string, unknown>);

    if (msg.tool_calls?.length) {
      for (const tc of msg.tool_calls) {
        const args = JSON.parse(tc.function.arguments || '{}') as Record<string, any>;
        let output: Record<string, unknown>;
        if (tc.function.name === 'get_weather_forecast') {
          weatherSnapshot = await params.tools.get_weather_forecast({ location: args.location, time: args.time });
          output = weatherSnapshot as unknown as Record<string, unknown>;
        } else if (tc.function.name === 'get_departure_risk') {
          riskEvaluation = await params.tools.get_departure_risk({ departureId: args.departureId });
          output = riskEvaluation as unknown as Record<string, unknown>;
        } else if (tc.function.name === 'cancel_departure') {
          if (!riskEvaluation?.hardThresholdBreached || !params.policyAutoCancel) {
            output = { blocked: true, reason: 'Guard: hardThresholdBreached & policyAutoCancel required' };
          } else {
            output = await params.tools.cancel_departure({ departureId: args.departureId, reason: args.reason });
            executedAction = 'CANCELLED';
          }
        } else {
          output = { error: 'Unknown tool' };
        }
        params.trace.push({ tool: tc.function.name, input: args, output });
        messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(output) });
      }
      continue;
    }

    const jsonMatch = (msg.content ?? '').match(/\{[\s\S]*\}/);
    const parsed = AgentJsonSchema.parse(JSON.parse(jsonMatch ? jsonMatch[0] : '{}'));
    // Enforce deterministic safety guard even on final response
    if (riskEvaluation?.hardThresholdBreached && params.policyAutoCancel && parsed.confidence >= params.minConf && executedAction === 'NONE') {
      const cOut = await params.tools.cancel_departure({
        departureId: params.departureId,
        reason: `Policy auto-cancel: ${riskEvaluation.breachedRules.join(', ')}`,
      });
      params.trace.push({ tool: 'cancel_departure', input: { departureId: params.departureId }, output: cOut });
      executedAction = 'CANCELLED';
    }
    return {
      agentMode: 'GEMINI',
      modelName: params.modelName,
      recommendedAction: parsed.recommendedAction,
      executedAction,
      confidence: parsed.confidence,
      rationale: parsed.rationale,
      toolTrace: params.trace,
      weatherSnapshot,
      riskEvaluation,
    };
  }
  throw new Error('OpenRouter tool loop exceeded max iterations');
}

async function runGoogleGeminiLoop(params: {
  departureId: string;
  locationName: string;
  startsAtIso: string;
  policyAutoCancel: boolean;
  apiKey: string;
  modelName: string;
  minConf: number;
  tools: AgentToolContext;
  trace: AgentDecisionOutput['toolTrace'];
}): Promise<AgentDecisionOutput> {
  const forecast = await params.tools.get_weather_forecast({ location: params.locationName, time: params.startsAtIso });
  params.trace.push({ tool: 'get_weather_forecast', input: { location: params.locationName }, output: forecast as unknown as Record<string, unknown> });
  const risk = await params.tools.get_departure_risk({ departureId: params.departureId });
  params.trace.push({ tool: 'get_departure_risk', input: { departureId: params.departureId }, output: risk as unknown as Record<string, unknown> });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.modelName}:generateContent?key=${params.apiKey}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Summarize safety decision as strict JSON {"recommendedAction":"PROCEED|MONITOR|CANCEL","confidence":0..1,"rationale":"..."} for risk=${JSON.stringify(risk)}`,
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Google AI HTTP ${res.status}`);
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  const parsed = AgentJsonSchema.parse(JSON.parse(jsonMatch ? jsonMatch[0] : '{}'));
  let executedAction: 'NONE' | 'CANCELLED' = 'NONE';
  if (risk.hardThresholdBreached && params.policyAutoCancel && parsed.confidence >= params.minConf) {
    const out = await params.tools.cancel_departure({
      departureId: params.departureId,
      reason: `Automated safety cancellation: ${risk.breachedRules.join(', ')}`,
    });
    params.trace.push({ tool: 'cancel_departure', input: { departureId: params.departureId }, output: out });
    executedAction = 'CANCELLED';
  }
  return {
    agentMode: 'GEMINI',
    modelName: params.modelName,
    recommendedAction: parsed.recommendedAction,
    executedAction,
    confidence: parsed.confidence,
    rationale: parsed.rationale,
    toolTrace: params.trace,
    weatherSnapshot: forecast,
    riskEvaluation: risk,
  };
}
