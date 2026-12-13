#!/usr/bin/env node
/**
 * Decision hash-chain verifier (contracts-v2 F3).
 *   node infra/db/verify-hash-chain.mjs            # verify DB chain (DATABASE_URL)
 *   node infra/db/verify-hash-chain.mjs --selftest # in-memory synthetic chain
 *
 * Canonicalisation (Stage 0b spec): sorted-key JSON of
 * { agentMode, confidence, departureId, decisionId, rationale,
 *   recommendedAction, riskScore } with no whitespace, UTF-8;
 * hash = SHA-256(prevHash + canonical), genesis prevHash = "GENESIS".
 * Exit 0 = chain valid (or selftest passes), 1 = broken, 2 = usage/config error.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function canonicalise(row) {
  const sorted = {};
  for (const k of Object.keys(row).sort()) sorted[k] = row[k];
  return JSON.stringify(sorted);
}

export function chainHash(prevHash, canonicalRow) {
  return createHash('sha256').update(prevHash + canonicalise(canonicalRow), 'utf8').digest('hex');
}

export function verifyChain(rows) {
  let prev = 'GENESIS';
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.prevHash !== prev) {
      return { valid: false, entriesChecked: i + 1, brokenAtDecisionId: r.decisionId ?? r.id ?? null };
    }
    if (chainHash(prev, r.canonicalRow ?? r) !== r.hash) {
      return { valid: false, entriesChecked: i + 1, brokenAtDecisionId: r.decisionId ?? r.id ?? null };
    }
    prev = r.hash;
  }
  return { valid: true, entriesChecked: rows.length, brokenAtDecisionId: null, recomputedTipHash: prev };
}

function selftest() {
  const base = [
    { decisionId: 'd1', departureId: 'dep-1', agentMode: 'SIMULATION', riskScore: 22, recommendedAction: 'PROCEED', confidence: 0.81, rationale: 'Clear morning.' },
    { decisionId: 'd2', departureId: 'dep-1', agentMode: 'SIMULATION', riskScore: 48, recommendedAction: 'MONITOR', confidence: 0.73, rationale: 'Rain building.' },
    { decisionId: 'd3', departureId: 'dep-1', agentMode: 'GEMINI', riskScore: 92, recommendedAction: 'CANCEL', confidence: 0.94, rationale: 'Hard breach confirmed.' },
  ];
  let prev = 'GENESIS';
  const rows = base.map((canonicalRow) => {
    const hash = chainHash(prev, canonicalRow);
    const row = { canonicalRow, prevHash: prev, hash, decisionId: canonicalRow.decisionId };
    prev = hash;
    return row;
  });
  const ok = verifyChain(rows);
  const tampered = rows.map((r) => (r.decisionId === 'd2'
    ? { ...r, canonicalRow: { ...r.canonicalRow, rationale: 'Tampered after the fact.' } }
    : r));
  const bad = verifyChain(tampered);
  console.log(`selftest valid-chain: valid=${ok.valid} checked=${ok.entriesChecked} tip=${(ok.recomputedTipHash ?? '').slice(0, 12)}`);
  console.log(`selftest tampered: valid=${bad.valid} brokenAt=${bad.brokenAtDecisionId}`);
  const pass = ok.valid === true && bad.valid === false && bad.brokenAtDecisionId === 'd2';
  console.log(pass ? 'SELFTEST_OK' : 'SELFTEST_FAIL');
  return pass ? 0 : 1;
}

function loadDriver(name, repoRoot) {
  for (const anchor of ['services/catalog-booking/package.json', 'services/weather-ai/package.json', 'package.json']) {
    try {
      return createRequire(join(repoRoot, anchor, '..', 'noop.js'))(name);
    } catch { /* next anchor */ }
  }
  throw new Error(`Cannot resolve driver "${name}"; run pnpm install first.`);
}

async function main() {
  if (process.argv.includes('--selftest')) return selftest();
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required (or use --selftest).');
    return 2;
  }
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pg = loadDriver('pg', repoRoot);
  const pool = new pg.Pool({ connectionString: url });
  try {
    const { rows } = await pool.query(
      `SELECT id, departure_id, agent_mode, recommended_action, confidence, rationale, risk_evaluation, prev_hash, hash
       FROM ai_decisions WHERE prev_hash IS NOT NULL ORDER BY created_at ASC, id ASC`,
    );
    const chainRows = rows.map((r) => ({
      decisionId: r.id,
      prevHash: r.prev_hash,
      hash: r.hash,
      canonicalRow: {
        agentMode: r.agent_mode,
        confidence: Number(r.confidence),
        departureId: r.departure_id,
        decisionId: r.id,
        rationale: r.rationale,
        recommendedAction: r.recommended_action,
        riskScore: r.risk_evaluation?.riskScore ?? 0,
      },
    }));
    const result = verifyChain(chainRows);
    console.log(JSON.stringify(result));
    console.log(result.valid ? 'CHAIN_VALID' : 'CHAIN_BROKEN');
    return result.valid ? 0 : 1;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`verify-hash-chain FAILED: ${err.message}`);
      process.exit(2);
    });
}
