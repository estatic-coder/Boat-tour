import { Controller, Get, Post, HttpCode, Param, Body, Query, Headers, HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { Decisions, authorize, failure, type Canonical } from './decisions.js';
import { cancel } from './actions.js';
import { forecast, type Scenario } from './forecast.js';
import { risk, type Departure } from './risk.js';
import { lookup } from './health.js';
import { runModel, mode } from './model.js';

const id = z.string().uuid();
const injection = z.object({ departureId: id, scenario: z.enum(['RAIN', 'ROUGH_SEA', 'HIGH_WIND', 'CLEAR']) }).strict();
const guidance = z
  .object({
    action: z.enum(['PROCEED', 'MONITOR', 'CANCEL']),
    confidence: z.number().min(0).max(1),
    rationale: z.string(),
    toolCallRefs: z.array(z.number().int()).min(2),
  })
  .strict();
export function grounded(input: unknown, evidence: string, expected: string) {
  const result = guidance.parse(input);
  if (result.rationale !== evidence || result.action !== expected || result.toolCallRefs.join(',') !== '0,1')
    throw new Error('UNGROUNDED');
  return result;
}
export function permitted(hard: boolean, confidence: number, min: number, policy: boolean) {
  return hard && confidence >= min && policy;
}
export function toolArgs(input: unknown, departureId: string) {
  return z
    .object({ departureId: z.literal(departureId) })
    .strict()
    .parse(input);
}
const details = `SELECT id AS "decisionId",departure_id AS "departureId",agent_mode AS "agentMode",
 CASE WHEN admin_override_action IS NOT NULL THEN 'OVERRIDDEN' WHEN executed_action='CANCELLED' THEN 'EXECUTED' ELSE 'RECOMMENDED' END AS "decisionAction",
 (risk_evaluation->>'riskScore')::int AS "riskScore",risk_evaluation->'level' AS "riskLevel",
 risk_evaluation->'hardBreach' AS "hardThresholdBreached",risk_evaluation->'breaches' AS "breachedRules",
 recommended_action AS "recommendedAction",confidence,rationale,tool_calls AS "toolCalls",admin_override_reason AS "overrideReason",created_at AS "createdAt" FROM ai_decisions`;
export class Agent {
  constructor(
    private db: Pool,
    private redis: Redis,
    private chain: Decisions,
  ) {}
  async list(dep?: string, page = 1, size = 20) {
    return (
      await this.db.query(
        details + ' WHERE ($1::uuid IS NULL OR departure_id=$1) ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3',
        [dep, size, (page - 1) * size],
      )
    ).rows;
  }
  async one(key: string) {
    const {
      rows: [r],
    } = await this.db.query(details + ' WHERE id=$1', [id.parse(key)]);
    if (!r) throw failure('NOT_FOUND', 404);
    return r;
  }
  async evaluate(dep: string, scenario?: Scenario) {
    const {
      rows: [d],
    } = await this.db.query<Departure>(lookup, [id.parse(dep)]);
    if (!d) throw failure('NOT_FOUND', 404);
    const data = await forecast(d, new Date(), fetch, scenario);
    const point = data.hours.find((h) => Date.parse(h.at) <= +d.startsAt && Date.parse(h.at) + 3600000 > +d.startsAt);
    if (!point) throw failure('NO_FORECAST', 503);
    const weather = { ...point, source: data.source };
    const assessment = risk(d.category, point);
    const expected = assessment.hardBreach ? 'CANCEL' : assessment.breaches.length ? 'MONITOR' : 'PROCEED';
    const evidence = assessment.factors
      .filter((f) => f.key !== 'base' && (f.contribution || expected === 'PROCEED'))
      .map((f) => f.label)
      .join('. ');
    const calls: object[] = [];
    const names = ['get_weather_forecast', 'get_departure_risk'];
    async function execute(tool: string, args: unknown) {
      if (names[calls.length] !== tool) throw new Error('TOOL_DENIED');
      const input = toolArgs(args, dep);
      const output = calls.length ? { ...assessment, expected, evidence } : weather;
      calls.push({ tool, input, output });
      return output;
    }
    let agentMode: Canonical['agentMode'] = 'SIMULATION';
    let confidence = scenario ? 0.95 : data.source === 'LIVE' ? 0.9 : 0.4;
    if (mode() === 'GEMINI' && !scenario) {
      try {
        const result = await runModel(
          'For departure ' +
            dep +
            ' call get_weather_forecast then get_departure_risk with departureId. Return JSON only with action equal to expected, confidence 0 to 1, rationale exactly equal to evidence, toolCallRefs [0,1].',
          names.map((name) => ({
            name,
            description: name,
            parameters: { type: 'OBJECT', properties: { departureId: { type: 'STRING' } }, required: ['departureId'] },
          })),
          execute,
        );
        if (calls.length !== 2) throw new Error('MISSING_EVIDENCE');
        confidence = grounded(result, evidence, expected).confidence;
        agentMode = 'GEMINI';
      } catch {
        calls.length = 0;
        confidence = 0;
      }
    }
    if (agentMode === 'SIMULATION') for (const name of names) await execute(name, { departureId: dep });
    const auto = permitted(
      assessment.hardBreach,
      confidence,
      Number(process.env.AUTO_CANCEL_CONFIDENCE ?? 0.85),
      process.env.AUTO_CANCEL === 'true' && d.category === 'BOAT' && (data.source === 'LIVE' || Boolean(scenario)),
    );
    const decisionId = randomUUID();
    const row = {
      decisionId,
      departureId: dep,
      agentMode,
      riskScore: assessment.score,
      recommendedAction: expected,
      confidence,
      rationale: agentMode + ' · ' + evidence,
    } satisfies Canonical;
    await this.chain.append(
      row,
      agentMode === 'GEMINI' ? process.env.GEMINI_MODEL! : 'scripted-simulation',
      weather,
      {
        ...assessment,
        level:
          assessment.score >= 80
            ? 'CRITICAL'
            : assessment.score >= 60
              ? 'HIGH'
              : assessment.score >= 35
                ? 'MODERATE'
                : 'LOW',
      },
      calls,
      auto,
    );
    if (scenario) await this.redis.set('scenario:' + dep, scenario, 'EX', 3600);
    await this.redis.del('health:' + dep, 'departures:' + new Date(+d.startsAt + 19800000).toISOString().slice(0, 10));
    const result = await this.one(decisionId);
    console.log(JSON.stringify({ agentMode, decisionId, action: result.decisionAction }));
    return result;
  }
  async review(
    key: string,
    actor: string,
    override?: { action: 'KEEP_DEPARTURE' | 'CANCEL_DEPARTURE'; reason: string },
  ) {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const {
        rows: [d],
      } = await c.query('SELECT * FROM ai_decisions WHERE id=$1 FOR UPDATE', [id.parse(key)]);
      if (!d) throw failure('NOT_FOUND', 404);
      if (!override && (d.recommended_action !== 'CANCEL' || d.admin_override_action))
        throw failure('NOT_RECOMMENDED', 409);
      if (override?.action === 'KEEP_DEPARTURE' && d.executed_action === 'CANCELLED')
        throw failure('ALREADY_CANCELLED', 409);
      if (d.executed_action !== 'CANCELLED' && d.admin_override_action !== override?.action) {
        const shouldCancel = override?.action !== 'KEEP_DEPARTURE';
        if (
          shouldCancel &&
          !(await cancel(
            c,
            d.departure_id,
            d.id,
            override?.reason ?? d.rationale,
            override ? 'ADMIN_OVERRIDE' : 'ADMIN_MANUAL',
          ))
        )
          throw failure('DEPARTURE_UNAVAILABLE', 409);
        await c.query(
          'UPDATE ai_decisions SET admin_override_action=$2,admin_override_reason=$3,executed_action=$4 WHERE id=$1',
          [key, override?.action, override?.reason, shouldCancel ? 'CANCELLED' : 'NONE'],
        );
        await c.query(
          "INSERT INTO audit_logs(id,actor_id,actor_role,action,target_type,target_id,metadata) VALUES($1,$2,'admin',$3,'decision',$4,$5)",
          [randomUUID(), actor, override ? 'weather.override' : 'weather.approve', key, override ?? {}],
        );
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
    return this.one(key);
  }
  async scan() {
    const { rows } = await this.db.query(
      "SELECT id FROM departures d WHERE status='SCHEDULED' AND starts_at BETWEEN now() AND now()+interval '48 hours' AND NOT EXISTS (SELECT 1 FROM ai_decisions WHERE departure_id=d.id AND created_at>now()-interval '1 hour') ORDER BY starts_at LIMIT 50",
    );
    for (const row of rows) await this.evaluate(row.id);
  }
}
async function admin<T>(auth: string, job: (sub: string) => Promise<T>) {
  try {
    const a = authorize(auth);
    if (a.role !== 'admin') throw failure('FORBIDDEN', 403);
    return await job(a.sub);
  } catch (e) {
    if (e instanceof HttpException) throw e;
    if (e instanceof z.ZodError) throw failure('INVALID_REQUEST', 400);
    throw failure('EVALUATION_UNAVAILABLE', 503);
  }
}
@Controller('api/v1')
export class WeatherApi {
  constructor(private agent: Agent) {}
  @Post('demo/inject-weather') @HttpCode(200) inject(@Headers('authorization') auth: string, @Body() body: unknown) {
    return admin(auth, async () => {
      if (process.env.DEMO_MODE !== 'true') throw failure('NOT_FOUND', 404);
      const v = injection.parse(body);
      return this.agent.evaluate(v.departureId, v.scenario);
    });
  }
  @Post('admin/weather/evaluate/:id') @HttpCode(200) evaluate(
    @Headers('authorization') auth: string,
    @Param('id') key: string,
  ) {
    return admin(auth, () => this.agent.evaluate(key));
  }
  @Get('admin/weather/decisions') list(@Headers('authorization') auth: string, @Query() input: unknown) {
    return admin(auth, () => {
      const q = z
        .object({
          departureId: id.optional(),
          page: z.coerce.number().int().positive().default(1),
          pageSize: z.coerce.number().int().positive().max(100).default(20),
        })
        .parse(input);
      return this.agent.list(q.departureId, q.page, q.pageSize);
    });
  }
  @Get('admin/weather/decisions/:id') one(@Headers('authorization') auth: string, @Param('id') key: string) {
    return admin(auth, () => this.agent.one(key));
  }
  @Post('admin/weather/decisions/:id/approve') @HttpCode(200) approve(
    @Headers('authorization') auth: string,
    @Param('id') key: string,
  ) {
    return admin(auth, (sub) => this.agent.review(key, sub));
  }
  @Post('admin/weather/decisions/:id/override') @HttpCode(200) override(
    @Headers('authorization') auth: string,
    @Param('id') key: string,
    @Body() input: unknown,
  ) {
    return admin(auth, (sub) =>
      this.agent.review(
        key,
        sub,
        z
          .object({ action: z.enum(['KEEP_DEPARTURE', 'CANCEL_DEPARTURE']), reason: z.string().trim().min(1).max(500) })
          .parse(input),
      ),
    );
  }
}
