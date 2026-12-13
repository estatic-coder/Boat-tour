import test from 'node:test';
import assert from 'node:assert/strict';
import { message, event } from './events.js';
test('cancellation templates cover all seeded languages', () =>
  assert.equal(new Set(['ml', 'hi', 'en', 'fr'].map((l) => message('departure.cancelled', l))).size, 4));
test('no notification for a health score', () => assert.equal(message('departure.health.changed', 'en'), undefined));
test('malformed envelopes rejected', () => assert.ok(!event.safeParse({}).success));
