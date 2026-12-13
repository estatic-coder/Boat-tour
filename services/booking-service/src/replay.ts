import { createHash } from 'node:crypto';
import { z } from 'zod';

export interface Receipt<T> {
  digest: string;
  response: T;
}
export interface ReceiptStore<T> {
  // Must lock the key even on a miss and participate in the caller's transaction.
  lock(key: string): Promise<Receipt<T> | undefined>;
  store(key: string, value: Receipt<T>): Promise<void>;
}

export async function once<T>(
  store: ReceiptStore<T>,
  header: string,
  actorId: string,
  operation: string,
  body: Record<string, string | number | boolean>,
  run: (key: string) => Promise<T>,
) {
  const key = z.string().uuid().parse(header).toLowerCase();
  // Booking mutation schemas have flat bodies. Operation includes any path ID.
  const entries = Object.keys(body)
    .sort()
    .map((k) => [k, body[k]]);
  const digest = createHash('sha256')
    .update(JSON.stringify([actorId, operation, entries]))
    .digest('hex');
  const receipt = await store.lock(key);
  if (receipt) {
    if (receipt.digest !== digest) throw new Error('IDEMPOTENCY_CONFLICT');
    return receipt.response;
  }
  const response = await run(key);
  await store.store(key, { digest, response });
  return response;
}
