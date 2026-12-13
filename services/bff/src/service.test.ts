import test from 'node:test';
import assert from 'node:assert/strict';
import { authorize, authenticate, server } from './policy.js';
test('roles and demo flag', () => {
  for (const p of ['guide/departures', 'admin/alerts', 'tickets/verify', 'demo/reset'])
    assert.throws(() => authorize(p, 'POST', 'tourist', true), { status: 403 });
  assert.throws(() => authorize('demo/reset', 'POST', 'admin', false), { status: 404 });
  assert.throws(() => authenticate(undefined, ''), { status: 401 });
  authorize('guide/departures', 'GET', 'guide', true);
  authorize('admin/alerts', 'GET', 'admin', true);
});
test('routes health separately from catalog', () => assert.equal(server('departures/id/health'), 'WEATHER_URL'));
