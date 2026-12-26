import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createState } from '../server/store.mjs';
import { serve } from './helpers.mjs';

const { app, dir, get, post, raw, close } = await serve(); test.after(close);
const { body: boot } = await get('boot'), { dataset } = boot, last = dataset.dates.at(-1);

test('boot describes the demo market and stops at the seal', () => {
  assert.equal(dataset.kind, 'demo'); assert.equal(dataset.symbols.length, 120);
  assert.ok(dataset.dates[dataset.limit] < dataset.sealedFrom && dataset.dates[dataset.limit + 1] >= dataset.sealedFrom);
  const state = id => dataset.strategies.find(x => x.id === id).state; assert.equal(state('E02'), 'ready');
  assert.equal(JSON.stringify(dataset.strategies).includes('function'), false); assert.ok(boot.modules.length > 14 && boot.modules.every(m => /^[a-z]+$/.test(m.id)));
});

test('nothing after the seal leaves the server, whatever is asked', async () => {
  const asked = ['watch', 'signals?ids=E02,E03&symbol=D001', 'strategy?id=E02', 'cases?id=E02', 'report?id=E02', 'report/trades?id=E02', 'ruin?id=E02', 'briefs?ids=E02', 'next?ids=E02'];
  const walk = (x, seen) => { if (typeof x === 'string') { for (const [d] of x.matchAll(/\d{4}-\d\d-\d\d(?!T)/g)) seen(d); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== 'sealedFrom' && k !== 'at') walk(v, seen); };
  const now = new Date().toISOString().slice(0, 10);
  for (const path of asked) {
    const { status, body } = await get(path + (path.includes('?') ? '&' : '?') + 'day=' + last); assert.equal(status, 200, path);
    walk(body, d => assert.ok(d < dataset.sealedFrom || d === now, `${path} tells about ${d}`));
    for (const key of ['day', 'toDay']) if (Number.isInteger(body[key])) assert.ok(body[key] <= dataset.limit, path);
  }
  for (const interval of ['1d', '1w', '1M']) { const { bars } = (await get(`candles?symbol=D001&interval=${interval}&day=${last}`)).body; assert.ok(bars.length > 5 && bars.at(-1)[0] * 1000 < Date.parse(dataset.sealedFrom)); }
  const { rows } = (await get('cases?id=E02&limit=1000&day=' + last)).body; assert.ok(rows.length > 20 && rows.every(x => x.day <= dataset.limit && !(x.known > dataset.limit)));
});

test('an answer for a past day does not change when more history exists', async () => {
  const day = dataset.dates[600], a = (await get('candles?symbol=D010&day=' + day)).body, b = (await get('candles?symbol=D010')).body;
  assert.deepEqual(b.bars.slice(0, a.bars.length), a.bars);
});

test('week and month bars add up, and a cut-short one is marked open', async () => {
  const [day, month, week] = await Promise.all(['1d', '1M', '1w'].map(async i => (await get('candles?symbol=D002&interval=' + i)).body.bars));
  const sum = a => a.reduce((x, b) => x + b[5], 0), high = a => Math.max(...a.map(b => b[2]));
  assert.ok(Math.abs(sum(day) - sum(month)) / sum(day) < 1e-3 && high(day) === high(month) && high(day) === high(week));
  const middle = dataset.dates.find((d, i) => i > 400 && new Date(d + 'T00:00:00Z').getUTCDay() === 3);
  assert.equal((await get('candles?symbol=D002&interval=1w&day=' + middle)).body.open, true);
});

test('ratio charts divide matching bars only', async () => {
  const { body } = await get('candles?symbol=D001/D002'), a = (await get('candles?symbol=D001')).body.bars, b = new Map((await get('candles?symbol=D002')).body.bars.map(x => [x[0], x]));
  assert.equal(body.ratio, true); const end = body.bars.at(-1), left = a.find(x => x[0] === end[0]), right = b.get(end[0]);
  assert.ok(Math.abs(end[4] - left[4] / right[4]) < 1e-6 && end[2] >= Math.max(end[1], end[4]) && end[3] <= Math.min(end[1], end[4]));
});

test('only this machine, only with the marker, only inside the folder', async () => {
  assert.equal((await raw('/api/ping', { host: 'evil.example' })).status, 403);
  assert.equal((await post('state', { key: 'a', value: 1 }, { 'content-type': 'application/json' })).status, 403);
  assert.equal((await post('state', { key: 'a', value: 1 }, { 'x-studio': '1', 'content-type': 'text/plain' })).status, 403);
  for (const id of [undefined, 7, '../data', 'nope']) assert.equal((await post('dataset', { id })).status, 404, String(id));
  assert.equal((await post('state', { key: 'no spaces', value: 1 })).status, 400);
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/core/..%2fpackage.json', '/core/%2e%2e/server/index.mjs', '/..%5cpackage.json', '/data/state.json', '/private/README.md']) assert.equal((await raw(path)).status, 404, path);
  assert.equal((await raw('/core/math.mjs')).status, 200); assert.equal((await get('candles?symbol=NOPE')).status, 404);
  for (const name of ['constructor', 'toString', '__proto__']) { assert.equal((await get(name)).status, 404); assert.equal((await post(name, {})).status, 404); }
});

test('interface state survives a restart, and an unreadable file is set aside, not lost', async () => {
  await post('state', { key: 'ui:test', value: { a: 1 } }); app.state.flush();
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'data', 'state.json'), 'utf8'))['ui:test'], { a: 1 });
  const place = join(dir, 'broken'); mkdirSync(place); writeFileSync(join(place, 'state.json'), '{"spaces": ['); assert.deepEqual(createState(place).all(), {});
  const kept = readdirSync(place).find(f => f.startsWith('state.json.unreadable-')); assert.equal(readFileSync(join(place, kept), 'utf8'), '{"spaces": [');
});
