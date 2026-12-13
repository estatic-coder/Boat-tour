import test from 'node:test';
import assert from 'node:assert/strict';
import { message, event } from './events.js';
test('cancellation templates cover all seeded languages', () =>
  assert.equal(new Set(['ml', 'hi', 'en', 'fr'].map((l) => message('departure.cancelled', l))).size, 4));
test('no notification for a health score', () => assert.equal(message('departure.health.changed', 'en'), undefined));
test('malformed envelopes rejected', () => assert.ok(!event.safeParse({}).success));
import { friendly } from './channels.js';
test('missing credentials or ungrounded provider copy uses labelled templates', async () => {
  const oldKey = process.env.GEMINI_API_KEY,
    oldModel = process.env.GEMINI_MODEL;
  try {
    delete process.env.GEMINI_API_KEY;
    const expected = { mode: 'SIMULATION', text: 'Guide arrived' };
    assert.deepEqual(await friendly(expected.text, 'en'), expected);
    process.env.GEMINI_API_KEY = crypto.randomUUID();
    process.env.GEMINI_MODEL = 'fixture';
    const provider = async () => Response.json({ candidates: [{ content: { parts: [{ text: 'Refund INR 500' }] } }] });
    assert.deepEqual(await friendly(expected.text, 'en', provider), expected);
  } finally {
    if (oldKey) process.env.GEMINI_API_KEY = oldKey;
    else delete process.env.GEMINI_API_KEY;
    if (oldModel) process.env.GEMINI_MODEL = oldModel;
    else delete process.env.GEMINI_MODEL;
  }
});
