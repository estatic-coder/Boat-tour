import { createHash, randomUUID } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import { MongoClient, type Db } from 'mongodb';
import type { Pool } from 'pg';
import {
  type RiskEvaluation,
  type TourCategory,
  type WeatherEvaluationResponse,
  type WeatherForecast,
} from '@excursions/shared-types';
import { OutboxRelay, StructuredLogger, createEventEnvelope, createPgPool, insertOutboxEvent } from '@excursions/observability';
import { RISK_CONFIG, evaluateDeterministicRisk } from './risk-engine.js';
import { type WeatherFixtureKey, fetchWeatherForecast } from './weather-provider.js';
import { runWeatherAgent } from './ai-agent.js';

/** F1: score → display level (contract fixtures: 18 GO / 55 WATCH / 88 AT_RISK). */
export function healthLevelForScore(score: number): 'GO' | 'WATCH' | 'AT_RISK' {
  if (score >= 75) return 'AT_RISK';
  if (score >= 35) return 'WATCH';
  return 'GO';
}

/** F1: per-factor contributions mirroring risk-engine increments (RISK_CONFIG). */
export function buildHealthFactors(
  category: TourCategory,
  forecast: WeatherForecast,
): Array<{ key: string; label: string; value: number | null; contribution: number }> {
  const cfg = RISK_CONFIG[category];
  const factors: Array<{ key: string; label: string; value: number | null; contribution: number }> = [];
  const band = (v: number, hard: number, soft: number, hardPts: number, softPts: number): number =>
    v >= hard ? hardPts : v >= soft ? softPts : 0;
  factors.push({
    key: 'rain',
    label: `Rain ${forecast.rainMmPerHr} mm/h${forecast.rainMmPerHr >= cfg.hardRainMmPerHr ? ' (hard breach)' : forecast.rainMmPerHr >= cfg.softRainMmPerHr ? ' (monitor band)' : ''}`,
    value: forecast.rainMmPerHr,
    contribution: band(forecast.rainMmPerHr, cfg.hardRainMmPerHr, cfg.softRainMmPerHr, 45, 22),
  });
  factors.push({
    key: 'wind',
    label: `Wind ${forecast.windSpeedKnots} knots${forecast.windSpeedKnots >= cfg.hardWindKnots ? ' (hard breach)' : forecast.windSpeedKnots >= cfg.softWindKnots ? ' (monitor band)' : ''}`,
    value: forecast.windSpeedKnots,
    contribution: band(forecast.windSpeedKnots, cfg.hardWindKnots, cfg.softWindKnots, 35, 18),
  });
  if (cfg.hardWaveMeters !== undefined && forecast.waveHeightMeters !== null) {
    factors.push({
      key: 'wave',
      label: `Wave height ${forecast.waveHeightMeters} m`,
      value: forecast.waveHeightMeters,
      contribution: forecast.waveHeightMeters >= cfg.hardWaveMeters ? 35 : 0,
    });
  }
  if (forecast.thunderstormRisk) {
    factors.push({
      key: 'thunderstorm',
      label: 'Thunderstorm risk present',
      value: null,
      contribution: cfg.hardThunderstorm ? 40 : 0,
    });
  }
  if (cfg.hardMinVisibilityKm !== undefined) {
    factors.push({
      key: 'visibility',
      label: `Visibility ${forecast.visibilityKm} km`,
      value: forecast.visibilityKm,
      contribution:
        forecast.visibilityKm <= cfg.hardMinVisibilityKm ? 30 : forecast.visibilityKm <= cfg.hardMinVisibilityKm * 2.5 ? 16 : 0,
    });
  }
  if (cfg.hardHeatC !== undefined) {
    factors.push({
      key: 'heat',
      label: `Temperature ${forecast.temperatureC} C`,
      value: forecast.temperatureC,
      contribution: forecast.temperatureC >= cfg.hardHeatC ? 30 : 0,
    });
  }
  return factors;
}

/** F5: deterministic natural-language filter extraction (SIMULATION path + fallback). */
export function parseConciergeQuery(query: string): {
  category?: string;
  language?: string;
  date?: string;
  sameDay?: boolean;
  maxPriceInr?: number;
} {
  const q = query.toLowerCase();
  const out: { category?: string; language?: string; date?: string; sameDay?: boolean; maxPriceInr?: number } = {};
  if (/boat|backwater|shikara|kettuvallam/.test(q)) out.category = 'BOAT';
  else if (/hike|trek|mountain|tea garden|munnar/.test(q)) out.category = 'HIKE';
  else if (/walk|heritage|city|fort/.test(q)) out.category = 'CITY_WALK';
  if (/malayalam/.test(q)) out.language = 'ml';
  else if (/hindi/.test(q)) out.language = 'hi';
  else if (/french/.test(q)) out.language = 'fr';
  else if (/english/.test(q)) out.language = 'en';
  const priceMatch = q.match(/(?:under|below|less than|within)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/) ??
    q.match(/([\d,]+)\s*(?:rupees|inr)/);
  if (priceMatch) out.maxPriceInr = Number(priceMatch[1].replace(/,/g, ''));
  if (/tomorrow/.test(q)) {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    out.date = d.toISOString().slice(0, 10);
  } else if (/today|same.day|same day/.test(q)) {
    out.sameDay = true;
    out.date = new Date().toISOString().slice(0, 10);
  }
  return out;
}

/** F3: canonical row JSON (sorted keys, no whitespace) + SHA-256 chain hash. */
export function canonicaliseDecisionRow(row: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(row).sort()) sorted[k] = row[k];
  return JSON.stringify(sorted);
}

export function computeChainHash(prevHash: string, canonicalRow: Record<string, unknown>): string {
  return createHash('sha256').update(prevHash + canonicaliseDecisionRow(canonicalRow), 'utf8').digest('hex');
}

@Injectable()
export class WeatherAiService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new StructuredLogger('weather-ai');
  private readonly pool: Pool = createPgPool();
  private readonly redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  private readonly mongoClient = new MongoClient(process.env.MONGO_URI ?? 'mongodb://localhost:27017/excursions_nosql');
  private mongoDb!: Db;
  private readonly outboxRelay = new OutboxRelay(this.pool, this.logger, 'weather-ai-outbox');

  async onModuleInit(): Promise<void> {
    await this.mongoClient.connect();
    this.mongoDb = this.mongoClient.db('excursions_nosql');
    await this.outboxRelay.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.outboxRelay.stop();
    await this.redis.quit();
    await this.mongoClient.close();
    await this.pool.end();
  }

  /**
   * Prometheus exposition (DB-derived gauges on scrape; pattern follows
   * legacy-sync metricsText). Dashboard contract: infra/monitoring/README.md.
   */
  async metricsText(): Promise<string> {
    const rows = await this.pool.query<{ agent_mode: string; recommended_action: string; n: string }>(
      'SELECT agent_mode, recommended_action, count(*)::text AS n FROM ai_decisions GROUP BY agent_mode, recommended_action',
    );
    const num = (v: string | undefined): number => {
      const n = Number(v ?? '0');
      return Number.isFinite(n) ? n : 0;
    };
    const lines: string[] = [
      '# HELP excursions_weather_decisions_total Weather agent decisions by mode/action (DB snapshot).',
      '# TYPE excursions_weather_decisions_total gauge',
    ];
    for (const r of rows.rows) {
      lines.push(
        `excursions_weather_decisions_total{mode="${r.agent_mode}",action="${r.recommended_action}"} ${num(r.n)}`,
      );
    }
    lines.push(
      '# HELP excursions_service_up 1 when this scrape succeeded.',
      '# TYPE excursions_service_up gauge',
      'excursions_service_up 1',
      '',
    );
    return lines.join('\n');
  }

  async health() {
    await this.pool.query('SELECT 1');
    return { status: 'ok', service: 'weather-ai' };
  }

  async evaluateDeparture(params: {
    departureId: string;
    injectedFixture?: WeatherFixtureKey;
    policyAutoCancel?: boolean;
  }): Promise<WeatherEvaluationResponse> {
    const { rows } = await this.pool.query<{
      id: string;
      starts_at: Date;
      status: string;
      category: TourCategory;
      location_name: string;
      pickup_lat: number;
      pickup_lng: number;
    }>(
      `SELECT d.id, d.starts_at, d.status, t.category, t.location_name, t.pickup_lat, t.pickup_lng
       FROM departures d JOIN tours t ON t.id = d.tour_id
       WHERE d.id = $1`,
      [params.departureId],
    );
    const dep = rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    let latestForecast: WeatherForecast | null = null;
    let latestRisk: RiskEvaluation | null = null;

    const decision = await runWeatherAgent({
      departureId: dep.id,
      locationName: dep.location_name,
      startsAtIso: dep.starts_at.toISOString(),
      policyAutoCancel: params.policyAutoCancel ?? true,
      tools: {
        get_weather_forecast: async () => {
          latestForecast = await fetchWeatherForecast({
            locationName: dep.location_name,
            lat: dep.pickup_lat,
            lng: dep.pickup_lng,
            category: dep.category,
            timeIso: dep.starts_at.toISOString(),
            injectedFixture: params.injectedFixture,
          });
          return latestForecast;
        },
        get_departure_risk: async () => {
          const fc =
            latestForecast ??
            (await fetchWeatherForecast({
              locationName: dep.location_name,
              lat: dep.pickup_lat,
              lng: dep.pickup_lng,
              category: dep.category,
              timeIso: dep.starts_at.toISOString(),
              injectedFixture: params.injectedFixture,
            }));
          latestRisk = evaluateDeterministicRisk(dep.id, dep.category, fc, params.policyAutoCancel ?? true);
          return latestRisk;
        },
        cancel_departure: async ({ departureId, reason }) => {
          return this.cancelDepartureIdempotent(departureId, reason, 'WEATHER_AI_SIMULATION');
        },
        find_alternative_departures: async ({ bookingId }) => {
          const url = `${process.env.CATALOG_BOOKING_URL ?? 'http://localhost:3001'}/internal/bookings/${bookingId}/alternatives`;
          const res = await fetch(url);
          return { alternatives: res.ok ? await res.json() : [] };
        },
      },
    });

    const decisionId = randomUUID();
    await this.pool.query(
      `INSERT INTO ai_decisions
       (id, departure_id, agent_mode, model_name, weather_snapshot, risk_evaluation, tool_calls, recommended_action, executed_action, confidence, rationale)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10,$11)`,
      [
        decisionId,
        dep.id,
        decision.agentMode,
        decision.modelName,
        JSON.stringify(decision.weatherSnapshot ?? latestForecast ?? {}),
        JSON.stringify(decision.riskEvaluation ?? latestRisk ?? {}),
        JSON.stringify(decision.toolTrace),
        decision.recommendedAction,
        decision.executedAction,
        decision.confidence,
        decision.rationale,
      ],
    );

    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('weather.decision.recorded', 'weather-ai', dep.id, {
          decisionId,
          departureId: dep.id,
          agentMode: decision.agentMode,
          decisionAction: decision.executedAction === 'CANCELLED' ? 'EXECUTED' : 'RECOMMENDED',
          riskScore: (((decision.riskEvaluation ?? latestRisk) as { riskScore?: number } | null)?.riskScore ?? 0),
          recommendedAction: decision.recommendedAction,
        }),
      );
    } finally {
      emitClient.release();
    }

    if (decision.executedAction === 'NONE' && decision.recommendedAction !== 'PROCEED') {
      await this.pool.query(
        `INSERT INTO admin_alerts (id, departure_id, alert_type, severity, message)
         VALUES ($1, $2, 'WEATHER_RISK', 'WARN', $3)`,
        [randomUUID(), dep.id, `AI recommends ${decision.recommendedAction} (${Math.round(decision.confidence * 100)}% conf): ${decision.rationale}`],
      );
    }

    return {
      decisionId,
      departureId: dep.id,
      agentMode: decision.agentMode,
      modelName: decision.modelName,
      recommendedAction: decision.recommendedAction,
      executedAction: decision.executedAction,
      confidence: decision.confidence,
      riskScore: (decision.riskEvaluation ?? latestRisk)?.riskScore ?? 0,
      rationale: decision.rationale,
      toolTrace: decision.toolTrace,
      createdAt: new Date().toISOString(),
    };
  }

  async cancelDepartureIdempotent(
    departureId: string,
    reason: string,
    triggeredBy: 'WEATHER_AI_AUTO' | 'WEATHER_AI_SIMULATION' | 'ADMIN_OVERRIDE' | 'ADMIN_MANUAL',
  ): Promise<{ cancelled: boolean; alreadyCancelled: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const depRes = await client.query<{ status: string; pickup_status: string }>(
        'SELECT status, pickup_status FROM departures WHERE id = $1 FOR UPDATE',
        [departureId],
      );
      const dep = depRes.rows[0];
      if (!dep) throw new NotFoundException('Departure not found');
      if (dep.status === 'CANCELLED') {
        await client.query('COMMIT');
        return { cancelled: true, alreadyCancelled: true };
      }

      await client.query(`UPDATE departures SET status = 'CANCELLED' WHERE id = $1`, [departureId]);
      const affected = await client.query<{ id: string; user_id: string }>(
        `UPDATE bookings SET status = 'CANCELLED'
         WHERE departure_id = $1 AND status IN ('CONFIRMED', 'PENDING_PAYMENT')
         RETURNING id, user_id`,
        [departureId],
      );
      await client.query(`UPDATE tickets SET status = 'REVOKED' WHERE departure_id = $1 AND status = 'ACTIVE'`, [departureId]);

      const affectedIds = affected.rows.map((r) => r.id);
      await insertOutboxEvent(
        client,
        createEventEnvelope('departure.cancelled', 'weather-ai', departureId, {
          departureId,
          reason,
          triggeredBy,
          aiDecisionId: null,
          affectedBookingIds: affectedIds,
        }),
      );
      await insertOutboxEvent(
        client,
        createEventEnvelope('tour.status.changed', 'weather-ai', departureId, {
          departureId,
          previousStatus: dep.status,
          newStatus: 'CANCELLED',
          pickupStatus: dep.pickup_status,
          changedBy: triggeredBy,
        }),
      );
      await client.query('COMMIT');

      const cacheKeys = await this.redis.keys('cache:tours:*');
      if (cacheKeys.length > 0) await this.redis.del(...cacheKeys);

      // Persist mock notifications in MongoDB + publish to Redis SSE
      for (const row of affected.rows) {
        const note = {
          userId: row.user_id,
          bookingId: row.id,
          departureId,
          channel: 'IN_APP',
          title: 'Weather Cancellation Alert — One-Tap Swap Ready',
          body: `${reason}. Choose a free reschedule or instant refund in one tap.`,
          read: false,
          createdAt: new Date(),
        };
        await this.mongoDb.collection('notifications_log').insertOne(note);
        await this.redis.publish(`sse:user:${row.user_id}`, JSON.stringify(note));
      }

      return { cancelled: true, alreadyCancelled: false };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async overrideDecision(decisionId: string, action: 'APPROVE_CANCEL' | 'KEEP_ACTIVE', reason: string, actorId: string) {
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      agent_mode: string;
      recommended_action: string;
      risk_evaluation: { riskScore?: number } | null;
    }>(
      'SELECT id, departure_id, agent_mode, recommended_action, risk_evaluation FROM ai_decisions WHERE id = $1',
      [decisionId],
    );
    const dec = rows[0];
    if (!dec) throw new NotFoundException('AI decision not found');

    if (action === 'APPROVE_CANCEL') {
      await this.cancelDepartureIdempotent(dec.departure_id, `Admin override: ${reason}`, 'ADMIN_OVERRIDE');
      await this.pool.query(
        `UPDATE ai_decisions SET executed_action = 'CANCELLED', admin_override_action = $1, admin_override_reason = $2 WHERE id = $3`,
        [action, reason, decisionId],
      );
    } else {
      await this.pool.query(
        `UPDATE ai_decisions SET admin_override_action = $1, admin_override_reason = $2 WHERE id = $3`,
        [action, reason, decisionId],
      );
    }

    await this.pool.query(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'ADMIN', 'AI_DECISION_OVERRIDE', 'AI_DECISION', $3, $4::jsonb)`,
      [randomUUID(), actorId, decisionId, JSON.stringify({ action, reason })],
    );
    const emitClient = await this.pool.connect();
    try {
      await insertOutboxEvent(
        emitClient,
        createEventEnvelope('weather.decision.recorded', 'weather-ai', dec.departure_id, {
          decisionId,
          departureId: dec.departure_id,
          agentMode: dec.agent_mode,
          decisionAction: action === 'APPROVE_CANCEL' ? 'EXECUTED' : 'OVERRIDDEN',
          riskScore: dec.risk_evaluation?.riskScore ?? 0,
          recommendedAction: dec.recommended_action,
        }),
      );
    } finally {
      emitClient.release();
    }
    return { decisionId, action, reason };
  }

  async cancelDepartureManual(departureId: string, reason: string, actorId?: string) {
    const result = await this.cancelDepartureIdempotent(departureId, reason, 'ADMIN_MANUAL');
    await this.pool.query(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'ADMIN', 'ADMIN_WEATHER_CANCEL_CALL', 'DEPARTURE', $3, $4::jsonb)`,
      [randomUUID(), actorId ?? '11111111-1111-4111-8111-111111111199', departureId, JSON.stringify({ reason, ...result })],
    );
    return { departureId, reason, ...result };
  }

  private decisionCanonicalRow(row: {
    id: string;
    departure_id: string;
    agent_mode: string;
    recommended_action: string;
    confidence: number;
    rationale: string;
    risk_evaluation: { riskScore?: number } | null;
  }): Record<string, unknown> {
    return {
      decisionId: row.id,
      departureId: row.departure_id,
      agentMode: row.agent_mode,
      riskScore: row.risk_evaluation?.riskScore ?? 0,
      recommendedAction: row.recommended_action,
      confidence: Number(row.confidence),
      rationale: row.rationale,
    };
  }

  /** F1: deterministic health score + 48h outlook for a departure. */
  async getDepartureHealth(departureId: string) {
    const { rows } = await this.pool.query<{
      id: string;
      tour_id: string;
      starts_at: Date;
      category: TourCategory;
      location_name: string;
      pickup_lat: number;
      pickup_lng: number;
    }>(
      `SELECT d.id, d.tour_id, d.starts_at, t.category, t.location_name, t.pickup_lat, t.pickup_lng
       FROM departures d JOIN tours t ON t.id = d.tour_id WHERE d.id = $1`,
      [departureId],
    );
    const dep = rows[0];
    if (!dep) throw new NotFoundException('Departure not found');

    // Freshest recent decision (<6h) reflects latest injected/live evaluation.
    const latest = await this.pool.query<{ weather_snapshot: WeatherForecast | null }>(
      `SELECT weather_snapshot FROM ai_decisions
       WHERE departure_id = $1 AND created_at > NOW() - INTERVAL '6 hours'
       ORDER BY created_at DESC LIMIT 1`,
      [departureId],
    );
    let forecast: WeatherForecast;
    const snap = latest.rows[0]?.weather_snapshot;
    if (snap && typeof snap.rainMmPerHr === 'number') {
      forecast = snap;
    } else {
      forecast = await fetchWeatherForecast({
        locationName: dep.location_name,
        lat: dep.pickup_lat,
        lng: dep.pickup_lng,
        category: dep.category,
        timeIso: dep.starts_at.toISOString(),
      });
    }
    const risk = evaluateDeterministicRisk(dep.id, dep.category, forecast, true);

    const outlook48h: Array<{
      at: string;
      rainMmPerHr: number;
      windKnots: number;
      waveHeightM: number | null;
      riskScore: number;
    }> = [];
    for (const hours of [0, 12, 24, 48]) {
      try {
        const at = new Date(Date.now() + hours * 3600 * 1000);
        const fc =
          hours === 0
            ? forecast
            : await fetchWeatherForecast({
                locationName: dep.location_name,
                lat: dep.pickup_lat,
                lng: dep.pickup_lng,
                category: dep.category,
                timeIso: at.toISOString(),
              });
        const r = hours === 0 ? risk : evaluateDeterministicRisk(dep.id, dep.category, fc, true);
        outlook48h.push({
          at: at.toISOString(),
          rainMmPerHr: fc.rainMmPerHr,
          windKnots: fc.windSpeedKnots,
          waveHeightM: fc.waveHeightMeters,
          riskScore: r.riskScore,
        });
      } catch {
        /* skip failed outlook point */
      }
    }

    return {
      departureId: dep.id,
      tourId: dep.tour_id,
      score: risk.riskScore,
      level: healthLevelForScore(risk.riskScore),
      factors: buildHealthFactors(dep.category, forecast),
      source: forecast.source === 'OPEN_METEO' ? 'LIVE' : 'FIXTURE',
      forecastWindowHours: 48,
      outlook48h,
      computedAt: new Date().toISOString(),
    };
  }

  /** F3: receipt for one decision with recomputed chain validity. */
  async getDecisionReceipt(decisionId: string, requester: { userId?: string; role?: string }) {
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      agent_mode: string;
      model_name: string | null;
      recommended_action: string;
      executed_action: string;
      admin_override_action: string | null;
      confidence: number;
      rationale: string;
      risk_evaluation: { riskScore?: number } | null;
      prev_hash: string | null;
      hash: string | null;
      created_at: Date;
    }>(
      `SELECT id, departure_id, agent_mode, model_name, recommended_action, executed_action,
              admin_override_action, confidence, rationale, risk_evaluation, prev_hash, hash, created_at
       FROM ai_decisions WHERE id = $1`,
      [decisionId],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException('AI decision not found');

    if (requester.role !== 'ADMIN') {
      const owns = await this.pool.query(
        'SELECT 1 FROM bookings WHERE departure_id = $1 AND user_id = $2 LIMIT 1',
        [row.departure_id, requester.userId ?? ''],
      );
      if (!owns.rows[0]) throw new ForbiddenException('Receipt restricted to admin or affected traveller');
    }

    const canonicalRow = this.decisionCanonicalRow(row);
    const storedPrev = row.prev_hash ?? 'GENESIS';
    const recomputed = computeChainHash(storedPrev, canonicalRow);
    const prevRes = await this.pool.query<{ hash: string }>(
      `SELECT hash FROM ai_decisions
       WHERE prev_hash IS NOT NULL AND (created_at, id) < ($1, $2)
       ORDER BY created_at DESC, id DESC LIMIT 1`,
      [new Date(row.created_at).toISOString(), row.id],
    );
    const expectedPrev = prevRes.rows[0]?.hash ?? 'GENESIS';
    const chainValid = row.hash !== null && row.hash === recomputed && storedPrev === expectedPrev;
    const decisionAction =
      row.admin_override_action === 'KEEP_ACTIVE'
        ? 'OVERRIDDEN'
        : row.admin_override_action === 'APPROVE_CANCEL' || row.executed_action === 'CANCELLED'
          ? 'EXECUTED'
          : 'RECOMMENDED';

    return {
      decisionId: row.id,
      departureId: row.departure_id,
      prevHash: storedPrev,
      hash: row.hash ?? recomputed,
      canonicalRow,
      agentMode: row.agent_mode,
      decisionAction,
      riskScore: canonicalRow.riskScore,
      recommendedAction: row.recommended_action,
      confidence: Number(row.confidence),
      rationale: row.rationale,
      createdAt: new Date(row.created_at).toISOString(),
      chainValid,
    };
  }

  /** F3: verify the whole chained segment (rows carrying prev_hash/hash). */
  async verifyDecisionChain() {
    const { rows } = await this.pool.query<{
      id: string;
      departure_id: string;
      agent_mode: string;
      recommended_action: string;
      confidence: number;
      rationale: string;
      risk_evaluation: { riskScore?: number } | null;
      prev_hash: string;
      hash: string;
    }>(
      `SELECT id, departure_id, agent_mode, recommended_action, confidence, rationale, risk_evaluation, prev_hash, hash
       FROM ai_decisions WHERE prev_hash IS NOT NULL ORDER BY created_at ASC, id ASC`,
    );
    let prev = 'GENESIS';
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (row.prev_hash !== prev || computeChainHash(prev, this.decisionCanonicalRow(row)) !== row.hash) {
        return { valid: false, entriesChecked: i + 1, brokenAtDecisionId: row.id, recomputedTipHash: null };
      }
      prev = row.hash;
    }
    return {
      valid: true,
      entriesChecked: rows.length,
      brokenAtDecisionId: null,
      recomputedTipHash: rows.length > 0 ? prev : null,
    };
  }

  /**
   * F5: AI Concierge with READ-ONLY tools (search_tours, get_health_score).
   * Cannot book, cancel, or move a customer. GEMINI mode only via OpenRouter
   * chat when a key is configured; any failure falls back to the deterministic
   * SIMULATION parser (labelled in the response).
   */
  async conciergeQuery(params: { query: string; language?: string }) {
    let mode: 'GEMINI' | 'SIMULATION' = 'SIMULATION';
    let modelName: string | null = null;
    let parsed = parseConciergeQuery(params.query);
    if (params.language) parsed.language = params.language;
    let reply: string | null = null;
    let explanation: string | null = null;

    const openRouterKey =
      process.env.OPENROUTER_API_KEY ||
      (process.env.GEMINI_API_KEY?.startsWith('sk-or-') ? process.env.GEMINI_API_KEY : '');
    const model = process.env.GEMINI_MODEL || 'google/gemini-2.5-flash';
    if (openRouterKey) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openRouterKey}` },
          body: JSON.stringify({
            model,
            temperature: 0,
            messages: [
              {
                role: 'system',
                content:
                  'You are a tour concierge assistant. Extract search filters only. Respond with JSON {"reply": string, "explanation": string, "structuredFilters": {"category"?: "BOAT"|"HIKE"|"CITY_WALK", "language"?: "en"|"ml"|"hi"|"fr", "date"?: "YYYY-MM-DD", "sameDay"?: boolean, "maxPriceInr"?: number}}. Never claim to book or cancel.',
              },
              { role: 'user', content: params.query },
            ],
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const content = data.choices?.[0]?.message?.content ?? '';
          const llm = JSON.parse(content) as {
            reply?: string;
            explanation?: string;
            structuredFilters?: typeof parsed;
          };
          if (llm.reply) {
            mode = 'GEMINI';
            modelName = model;
            reply = llm.reply;
            explanation = llm.explanation ?? '';
            if (llm.structuredFilters) parsed = { ...parsed, ...llm.structuredFilters };
          }
        }
      } catch {
        /* fall through to SIMULATION */
      }
    }

    const toolCalls: Array<{ tool: string; input: Record<string, unknown>; output: Record<string, unknown> }> = [];
    const qs = new URLSearchParams();
    if (parsed.category) qs.set('category', parsed.category);
    if (parsed.language) qs.set('language', parsed.language);
    if (parsed.date) qs.set('date', parsed.date);
    if (parsed.sameDay) qs.set('sameDay', 'true');
    // NOTE: maxPriceInr/date (tomorrow) are applied in-memory below; the
    // catalog q/date params are textual/ignored respectively.
    const catalogUrl = `${process.env.CATALOG_BOOKING_URL ?? 'http://localhost:3001'}/internal/tours?${qs.toString()}`;
    let tours: unknown[] = [];
    try {
      const res = await fetch(catalogUrl, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const body = (await res.json()) as { tours?: unknown[] } | unknown[];
        tours = Array.isArray(body) ? body : (body.tours ?? []);
      }
    } catch {
      tours = [];
    }
    // maxPriceInr is enforced here (catalog q-filter is textual).
    if (parsed.maxPriceInr) {
      tours = tours.filter((t) => {
        const price = (t as { priceInr?: number }).priceInr;
        return price === undefined || price <= (parsed.maxPriceInr as number);
      });
    }
    if (parsed.date && !parsed.sameDay) {
      tours = tours
        .map((t) => {
          const tour = t as { departures?: Array<{ startsAt?: string }> };
          return {
            ...(t as Record<string, unknown>),
            departures: (tour.departures ?? []).filter((d) => String(d.startsAt ?? '').startsWith(parsed.date as string)),
          };
        })
        .filter((t) => ((t.departures as unknown[])?.length ?? 0) > 0);
    }
    toolCalls.push({
      tool: 'search_tours',
      input: { ...parsed },
      output: { count: tours.length },
    });

    let healthNote = '';
    const firstDep = (tours[0] as { departures?: Array<{ id: string }> } | undefined)?.departures?.[0];
    if (firstDep) {
      try {
        const health = await this.getDepartureHealth(firstDep.id);
        toolCalls.push({
          tool: 'get_health_score',
          input: { departureId: firstDep.id },
          output: { score: health.score, level: health.level, source: health.source },
        });
        healthNote = ` Top result health: ${health.level} (${health.score}/100, ${health.source}).`;
      } catch {
        /* health is best-effort context */
      }
    }

    if (!reply) {
      reply = `Found ${tours.length} tour(s) matching your filters.`;
      const parts = [
        parsed.category ? `category=${parsed.category}` : null,
        parsed.language ? `language=${parsed.language}` : null,
        parsed.date ? `date=${parsed.date}` : null,
        parsed.maxPriceInr ? `maxPriceInr=${parsed.maxPriceInr}` : null,
      ].filter(Boolean);
      explanation = `Deterministic filter extraction (${mode}): ${parts.length ? parts.join(', ') : 'no filters matched'}. Read-only search — nothing was booked.${healthNote}`;
    } else if (healthNote && !explanation?.includes(healthNote.trim())) {
      explanation = `${explanation ?? ''}${healthNote}`;
    }

    return {
      reply,
      explanation: explanation ?? '',
      agentMode: mode,
      modelName,
      structuredFilters: parsed,
      recommendedTours: tours.slice(0, 3),
      toolCalls,
    };
  }

  async listDecisions() {
    const { rows } = await this.pool.query(
      `SELECT a.*, t.title AS tour_title
       FROM ai_decisions a
       JOIN departures d ON d.id = a.departure_id
       JOIN tours t ON t.id = d.tour_id
       ORDER BY a.created_at DESC LIMIT 30`,
    );
    return rows;
  }

  async listUserNotifications(userId: string) {
    return this.mongoDb.collection('notifications_log').find({ userId }).sort({ createdAt: -1 }).limit(20).toArray();
  }
}
