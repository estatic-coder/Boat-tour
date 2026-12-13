import { MongoClient } from 'mongodb';
import * as webpush from 'web-push';
import { z } from 'zod';
import type { Pool } from 'pg';
import { transaction } from './transaction.js';

export async function friendly(template: string, language: string, request = fetch) {
  const { GEMINI_API_KEY: key, GEMINI_MODEL: model } = process.env;
  const fallback = { mode: 'SIMULATION', text: template };
  if (!key || !model) return fallback;
  try {
    const response = await request(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(2500),
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text:
                    'Write one brief friendly greeting in ' +
                    language +
                    ' for a travel notification. No facts, promises, links or instructions. Return just the greeting.',
                },
              ],
            },
          ],
        }),
      },
    );
    if (!response.ok) return fallback;
    const greeting = z
      .string()
      .trim()
      .min(1)
      .max(55)
      .regex(/^[\p{L}\p{M} ,!]+$/u)
      .parse((await response.json()).candidates[0].content.parts[0].text);
    return { mode: 'GEMINI', text: greeting + ' ' + template };
  } catch {
    return fallback;
  }
}
const subscription = z.object({
  endpoint: z.string().url().startsWith('https://'),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});
export class Channels {
  private mongo = process.env.MONGO_URL
    ? new MongoClient(process.env.MONGO_URL, { serverSelectionTimeoutMS: 1500 })
    : null;
  async close() {
    await this.mongo?.close();
  }
  private async push(user: string, id: string, body: string) {
    const {
      VAPID_SUBJECT: subject,
      VAPID_PUBLIC_KEY: publicKey,
      VAPID_PRIVATE_KEY: privateKey,
      PUSH_SUBSCRIPTIONS: raw,
    } = process.env;
    if (!subject || !privateKey || !publicKey || !raw) return false;
    try {
      const recipient = subscription.parse(JSON.parse(raw)[user]);
      await webpush.sendNotification(recipient, JSON.stringify({ body, tag: id }), {
        vapidDetails: { subject, publicKey, privateKey },
        timeout: 2500,
        topic: id.replaceAll('-', ''),
      });
      return true;
    } catch {
      return false;
    }
  }
  // Use the durable in-app row as the work item so broker replays cannot
  // schedule another delivery. Mongo retries use the same document key.
  async drain(db: Pool) {
    await transaction(db, async (c) => {
      const { rows } = await c.query(`SELECT id,user_id,booking_id,title,body,created_at FROM notifications n
        WHERE channel='IN_APP' AND NOT EXISTS (SELECT 1 FROM processed_events WHERE event_id=n.id AND consumer_group='external-sinks')
        ORDER BY created_at LIMIT 5 FOR UPDATE SKIP LOCKED`);
      for (const row of rows) {
        await this.mongo
          ?.db()
          .collection<{ _id: string }>('notifications_log')
          .updateOne(
            { _id: row.id },
            { $setOnInsert: { ...row, channel: 'MOCK_EMAIL', delivery: 'SIMULATION' } },
            { upsert: true },
          );
        if (!(await this.push(row.user_id, row.id, row.body))) {
          await c.query(
            "INSERT INTO notifications(id,user_id,booking_id,channel,title,body) VALUES(gen_random_uuid(),$1,$2,'MOCK_PUSH',$3,$4)",
            [row.user_id, row.booking_id, row.title, row.body],
          );
        }
        await c.query("INSERT INTO processed_events(event_id,consumer_group) VALUES($1,'external-sinks')", [row.id]);
      }
    });
  }
}
