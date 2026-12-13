import test from 'node:test';
import assert from 'node:assert/strict';
import { day, filters, matches } from './catalog.js';
test('Kerala date rolls over at 18:30 UTC', () => assert.equal(day(Date.parse('2026-12-13T18:30Z')), '2026-12-14'));
test('location, text and category are conjunctive', () => {
  const t = { id: 'abc', title: 'Canal trip', locationName: 'Alleppey', category: 'BOAT' };
  assert.ok(matches(t, filters.parse({ q: 'canAL', category: 'BOAT', location: 'allep' })));
  assert.ok(!matches(t, filters.parse({ q: 'canAL', category: 'HIKE' })));
  assert.throws(() => filters.parse({ date: '2026-02-30' }));
});
