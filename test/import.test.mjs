import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { prepare } from '../core/market.mjs';
import { demoMarket } from '../core/demo-market.mjs';
import { folderId, importFolder, jumpKind, loadDataset, toDaily } from '../server/importer.mjs';
import { serve } from './helpers.mjs';
import { addFamily } from '../core/signals.mjs';

addFamily({ id: 'T01', name: '要行业的策略', needs: 'W', test: () => () => false });      // imported files carry no sectors
const { dir, get, post, close } = await serve(); test.after(close);
const HEAD = 'date,open,high,low,close,volume', at = d => new Date(Date.UTC(2020, 0, 1) + d * 864e5).toISOString().slice(0, 10), row = (d, p, v = 100000) => `${at(d)},${p},${p * 1.01},${p * 0.99},${p},${v}`;
const folder = (name, files) => { const src = join(dir, name); mkdirSync(src); for (const [file, text] of Object.entries(files)) writeFileSync(join(src, file), text); return src; };
const wait = async () => { for (;;) { const { job } = (await get('import')).body; if (!job.running) return job; await new Promise(r => setTimeout(r, 20)); } };
const bring = async (path, name, sealedFrom) => { await post('import', { path, name, sealedFrom }); return wait(); };

test('sessions keep first open, last close and total volume', () => {
  const { days, bad, fixed } = toDaily([{ time: 86400, session: null, o: 1, h: 2, l: 0.5, c: 1.5, v: 5 }, { time: 90000, session: null, o: 1.5, h: 1.4, l: 1.2, c: 1.3, v: 7 }, { time: 172800, session: null, o: 0, h: 1, l: 1, c: 1, v: 1 }]);
  assert.deepEqual(days, [{ date: '1970-01-02', o: 1, h: 2, l: 0.5, c: 1.3, v: 12, n: 2 }]); assert.equal(bad, 1); assert.equal(fixed, 1);
});

test('importer folds intraday bars into sessions and flags broken adjustments', async () => {
  const rows = ['end,open,high,low,close,volume,session']; let price = 10;
  for (let d = 0; d < 90; d++) { if (d === 60) price /= 8; for (const hour of [13, 17]) { rows.push(`${at(d)} ${hour}:30:00,${price},${price * 1.02},${price * 0.98},${price * 1.01},100,${at(d)}`); price *= 1.01; } }
  const src = folder('in', { 'AAA_H4.csv.gz': gzipSync(rows.join('\n')), 'BBB.csv': [HEAD, ...Array.from({ length: 90 }, (_, d) => `${at(d)},5,5.1,4.9,5,10`)].join('\n'), 'BAD.csv': 'x,y\n1,2' });
  const meta = await importFolder(src, join(dir, 'out'), { id: 'local-t', name: 't', sealedFrom: '2020-03-01' });
  assert.deepEqual(meta.symbols.map(s => s.id), ['AAA', 'BBB']); assert.equal(meta.quality.skipped.length, 1); assert.equal(meta.quality.jumps.length, 1); assert.equal(meta.dates.length, 90);
  const a = prepare(loadDataset(join(dir, 'out'))).byId.get('AAA');
  assert.equal(a.v[0], 200); assert.ok(a.h[0] >= a.c[0]); assert.equal(a.start[59], 0); assert.equal(a.start[60], 60, 'windows do not cross the break');
});

test('real crashes stay in the series, splits and huge rises break it', async () => {
  assert.deepEqual([[10, 9], [10, 2.5], [8, 1], [10, 1.4], [10, 1.07], [2, 9], [2, 7.9]].map(x => jumpKind(...x)), [null, null, 'split', 'crash', 'crash', 'rise', null]);
  const src = folder('crash', { 'REAL.csv': [HEAD, ...Array.from({ length: 90 }, (_, d) => row(d, d < 60 ? 20 : 2.9))].join('\n') }), meta = await importFolder(src, join(dir, 'crash-out'), { id: 'local-c', name: 'c', sealedFrom: null });
  assert.deepEqual(meta.quality.jumps.map(j => j.kind), ['crash']); assert.equal(prepare(loadDataset(join(dir, 'crash-out'))).byId.get('REAL').start[80], 0, 'the fall is part of the history');
});

test('one folder is one data set however its path is written', () => {
  assert.equal(folderId(dir), folderId(join(dir, '..') + '/' + dir.split(/[\\/]/).at(-1) + '/')); assert.notEqual(folderId(dir), folderId(join(dir, 'other')));
  if (process.platform === 'win32') assert.equal(folderId(dir.toUpperCase().replaceAll('\\', '/')), folderId(dir));
});

test('what is sealed stays sealed: no hints in the description, no moving the date', async () => {
  // Falls by 90% on day 150 and stops trading on day 170; the seal starts on day 140.
  const src = folder('seal', { 'GONE.csv': [HEAD, ...Array.from({ length: 170 }, (_, d) => row(d, d < 150 ? 20 : 1.9))].join('\n'), 'STAY.csv': [HEAD, ...Array.from({ length: 200 }, (_, d) => row(d, 30))].join('\n') });
  const job = await bring(src, '封存', at(140)); assert.equal(job.error, null); assert.deepEqual([job.quality.jumps.length, job.quality.sealedJumps], [0, 1]);
  const { body: { dataset } } = await post('dataset', { id: job.id }); assert.deepEqual([dataset.quality.jumps.length, dataset.quality.sealedJumps], [0, 1]);
  assert.ok(dataset.symbols.every(s => s.to === dataset.limit), 'nobody can tell which one disappears later');
  for (const later of [at(180), null]) assert.match((await bring(src, '封存', later)).error, /不能推后/);
  const version = async () => { await bring(src, '封存', at(140)); return JSON.parse(readFileSync(join(dir, 'data', 'datasets', job.id, 'meta.json'), 'utf8')).version; };
  assert.equal(await version(), await version(), 'the same files are the same data'); await post('dataset', { id: 'demo' });
});

test('on imported data nothing is worked out before somebody asks, and then it is on record', async () => {
  const demo = demoMarket(), files = Object.fromEntries(demo.symbols.slice(0, 60).map(s => [s.id + '.csv', [HEAD, ...Array.from(s.c, (c, t) => [demo.dates[s.day[t]], s.o[t], s.h[t], s.l[t], c, s.v[t]].join(','))].join('\n')]));
  const job = await bring(folder('real', files), '行情', demo.sealedFrom); assert.equal(job.error, null); const { body: { dataset } } = await post('dataset', { id: job.id });
  const state = (list, id) => list.find(x => x.id === id).state; assert.deepEqual(['E02', 'E03', 'T01'].map(id => state(dataset.strategies, id)), ['locked', 'locked', 'missing']);
  const count = async () => (await get('journal?type=version')).body.entries.length, before = await count();
  assert.equal((await get('briefs?ids=E02')).body.rows[0].state, 'locked'); assert.equal((await get('strategy?id=E02')).body.stats, undefined); assert.equal((await get('signals?ids=E02&symbol=D001')).body.strategies.E02.marks, undefined);
  for (const path of ['report?id=E02', 'report/trades?id=E02', 'cases?id=E02', 'ruin?id=E02']) { const { status, body } = await get(path); assert.equal(status, 409, path); assert.match(body.error, /还没有在这个数据集上运行/); }
  assert.equal(await count(), before, 'looking is not running');
  assert.equal((await post('strategy/run', { id: 'T01' })).status, 409); assert.equal((await post('strategy/run', { id: 'E02' })).status, 200); assert.equal(await count(), before + 2, 'both versions');
  const line = (await get('journal?type=version')).body.entries[0]; assert.equal(line.simulated, false); assert.equal(line.dataset, job.id);
  const { list } = (await get('strategies')).body; assert.equal(state(list, 'E02'), 'ready'); assert.equal(state(list, 'E03'), 'locked');
  const r = (await get('report?id=E02')).body; assert.ok(r.detect.n > 5 && r.simulated === false && dataset.dates[r.day] < demo.sealedFrom); await post('dataset', { id: 'demo' });
});
