import { createHash, randomUUID } from 'node:crypto';
import { Controller, Get, Headers, HttpException, Param } from '@nestjs/common';
import type { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

export interface Canonical {
  decisionId: string;
  departureId: string;
  agentMode: 'SIMULATION' | 'GEMINI';
  riskScore: number;
  recommendedAction: 'PROCEED' | 'MONITOR' | 'CANCEL';
  confidence: number;
  rationale: string;
}
export interface Entry extends Canonical {
  prevHash: string;
  hash: string;
}
interface RecordRow extends Entry {
  decisionAction: 'RECOMMENDED' | 'EXECUTED' | 'OVERRIDDEN';
  createdAt: Date;
}
function canonical(r: Canonical) {
  const { agentMode, confidence, departureId, decisionId, rationale, recommendedAction, riskScore } = r;
  return { agentMode, confidence, decisionId, departureId, rationale, recommendedAction, riskScore };
}
export function chainHash(prev: string, r: Canonical) {
  return createHash('sha256')
    .update(prev + JSON.stringify(canonical(r)), 'utf8')
    .digest('hex');
}
export function verifyChain(entries: Entry[]) {
  let tip = 'GENESIS';
  for (const [i, row] of entries.entries()) {
    if (row.prevHash !== tip || row.hash !== chainHash(tip, row)) {
      return { valid: false, entriesChecked: i + 1, brokenAtDecisionId: row.decisionId, recomputedTipHash: null };
    }
    tip = row.hash;
  }
  return { valid: true, entriesChecked: entries.length, brokenAtDecisionId: null, recomputedTipHash: tip };
}

const selectRows = `SELECT id AS "decisionId",departure_id AS "departureId",agent_mode AS "agentMode",
 (risk_evaluation->>'riskScore')::float8 AS "riskScore",recommended_action AS "recommendedAction",
 confidence,rationale,prev_hash AS "prevHash",hash,created_at AS "createdAt",
 CASE WHEN admin_override_action IS NOT NULL THEN 'OVERRIDDEN'
 WHEN executed_action='CANCELLED' THEN 'EXECUTED' ELSE 'RECOMMENDED' END AS "decisionAction"
 FROM ai_decisions WHERE hash IS NOT NULL OR prev_hash IS NOT NULL ORDER BY created_at,id`;
export class Decisions {
  constructor(private db: Pool) {}
  async rows() {
    return (await this.db.query<RecordRow>(selectRows)).rows;
  }
  async receipt(id: string, user: string | null) {
    const rows = await this.rows();
    const row = rows.find((r) => r.decisionId === id);
    if (!row) throw failure('NOT_FOUND', 404);
    if (user) {
      const result = await this.db.query('SELECT 1 FROM bookings WHERE user_id=$1 AND departure_id=$2 LIMIT 1', [
        user,
        row.departureId,
      ]);
      if (!result.rowCount) throw failure('FORBIDDEN', 403);
    }
    return { ...row, canonicalRow: canonical(row), chainValid: verifyChain(rows).valid };
  }
  async append(row: Canonical, model: string, weather: object, risk: object, calls: object[]) {
    const client = await this.db.connect();
    try {
      // Acquire the session lock before opening the serializable snapshot.
      await client.query("SELECT pg_advisory_lock(hashtext('decision-chain'))");
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const entries = (await client.query<RecordRow>(selectRows)).rows;
      const checked = verifyChain(entries);
      if (!checked.valid || !checked.recomputedTipHash) throw new Error('CHAIN_BROKEN');
      const prev = checked.recomputedTipHash;
      const hash = chainHash(prev, row);
      await client.query(
        `INSERT INTO ai_decisions(id,departure_id,agent_mode,model_name,weather_snapshot,risk_evaluation,tool_calls,recommended_action,executed_action,confidence,rationale,prev_hash,hash,created_at)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'NONE',$9,$10,$11,$12,
 greatest(clock_timestamp(),(SELECT max(created_at)+interval '1 microsecond' FROM ai_decisions)))`,
        [
          row.decisionId,
          row.departureId,
          row.agentMode,
          model,
          weather,
          { ...risk, riskScore: row.riskScore },
          JSON.stringify(calls),
          row.recommendedAction,
          row.confidence,
          row.rationale,
          prev,
          hash,
        ],
      );
      const { decisionId, departureId, agentMode, riskScore, recommendedAction } = row;
      const payload = {
        decisionId,
        departureId,
        agentMode,
        decisionAction: 'RECOMMENDED',
        riskScore,
        recommendedAction,
      };
      const event = {
        id: randomUUID(),
        type: 'weather.decision.recorded',
        version: 1,
        key: departureId,
        occurredAt: new Date().toISOString(),
        payload,
      };
      await client.query('INSERT INTO outbox_events(id,topic,aggregate_id,payload) VALUES ($1,$2,$3,$4)', [
        event.id,
        event.type,
        decisionId,
        event,
      ]);
      await client.query('COMMIT');
      return { prevHash: prev, hash };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      try {
        await client.query("SELECT pg_advisory_unlock(hashtext('decision-chain'))");
        client.release();
      } catch {
        client.release(true);
      }
    }
  }
}

function failure(code: string, status: number) {
  return new HttpException({ error: { code, message: code.replaceAll('_', ' ').toLowerCase() } }, status);
}
function authorize(header?: string) {
  if (!header?.startsWith('Bearer ')) throw failure('UNAUTHORIZED', 401);
  try {
    return z
      .object({ role: z.enum(['admin', 'tourist', 'guide']), sub: z.string().uuid(), exp: z.number() })
      .parse(jwt.verify(header.slice(7), process.env.JWT_SECRET!, { algorithms: ['HS256'] }));
  } catch {
    throw failure('UNAUTHORIZED', 401);
  }
}
@Controller('api/v1/decisions')
export class DecisionApi {
  constructor(private decisions: Decisions) {}
  @Get('verify-chain')
  async verify(@Headers('authorization') auth: string) {
    if (authorize(auth).role !== 'admin') throw failure('FORBIDDEN', 403);
    return verifyChain(await this.decisions.rows());
  }
  @Get(':decisionId/receipt')
  async receipt(@Headers('authorization') auth: string, @Param('decisionId') id: string) {
    const actor = authorize(auth);
    if (actor.role === 'guide') throw failure('FORBIDDEN', 403);
    if (!z.string().uuid().safeParse(id).success) throw failure('NOT_FOUND', 404);
    return this.decisions.receipt(id.toLowerCase(), actor.role === 'admin' ? null : actor.sub);
  }
}
