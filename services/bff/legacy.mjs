import test from 'node:test';
import assert from 'node:assert/strict';
test('OpenCode CSV import, invalid row, checksum replay and seat invalidation', async () => {
  const base = process.env.API_BASE;
  async function request(path, body, token) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 200, path + ' HTTP ' + res.status);
    return res.json();
  }
  const { accessToken } = await request('/auth/login', {
    email: 'admin@demo.test',
    password: process.env.DEMO_PASSWORD,
  });
  const date = new Date(Date.now() + 86400000 + 19800000).toISOString().slice(0, 10);
  const seats = async () =>
    (await request('/tours?category=BOAT&availability=any&date=' + date))[0].departures.find((d) =>
      d.id.endsWith('4402'),
    ).seatsRemaining;
  const before = await seats();
  const body = { fileName: 'sample_java_export.csv' };
  const first = await request('/demo/import-legacy', body, accessToken);
  assert.equal(first.rowsTotal, 3);
  assert.equal(first.rowsImported, 2);
  assert.equal(first.rowsFailed, 1);
  const replay = await request('/admin/legacy/imports', body, accessToken);
  assert.equal(replay.status, 'DUPLICATE_SKIPPED');
  assert.equal(replay.id, first.id);
  assert.ok((await request('/admin/legacy/imports', undefined, accessToken)).some((r) => r.id === first.id));
  for (let i = 0; i < 30 && (await seats()) === before; i++) await new Promise((r) => setTimeout(r, 250));
  assert.equal(await seats(), before - 2);
});
