import type { Pool } from 'pg';

// A completed departure has one guide. Use its UUID as the payout's
// primary key so retries and concurrent workers cannot pay twice.
export async function recordPayouts(db: Pool, amountInr?: number) {
  if (amountInr !== undefined && (!Number.isSafeInteger(amountInr) || amountInr <= 0))
    throw new Error('INVALID_PAYOUT');
  const result = await db.query(
    `
 INSERT INTO guide_payouts(id,guide_id,departure_id,amount_inr,status,created_at)
 SELECT d.id,d.guide_id,d.id,$1,$2,now()
 FROM departures d
 WHERE d.status='COMPLETED' AND d.guide_id IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM guide_payouts p WHERE p.departure_id=d.id)
 ORDER BY d.id
 ON CONFLICT(id) DO NOTHING`,
    [amountInr ?? 0, amountInr === undefined ? 'HELD' : 'PENDING'],
  );
  return result.rowCount;
}

export function startPayouts(db: Pool, amountInr?: number) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  async function scan() {
    try {
      await recordPayouts(db, amountInr);
    } catch {
      console.warn('Guide payout recording delayed');
    }
    if (!stopped) timer = setTimeout(scan, 30000);
  }
  void scan();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
