// Indicators and strategies written in the studio: kept as files, fenced in, and judged by the same rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createScripts, follow, hold, PATIENCE } from '../server/scripts.mjs';
import { apart } from '../public/chart/chart-script.js';
import { indent, pieces } from '../public/modules/editor/words.js';
import { TEMPLATES } from '../public/app/templates.js';
import { serve, stock } from './helpers.mjs';

async function kept(run) { const dir = mkdtempSync(join(tmpdir(), '3xo-scripts-')), scripts = createScripts(dir); try { await run(scripts, dir); } finally { await scripts.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } }
const bars = (closes, more = {}) => closes.map((c, i) => ({ time: 1.6e9 + i * 86400, open: closes[i - 1] ?? c, high: c + 1, low: c - 1, close: c, volume: 100, closed: true, ...more })), wave = n => Array.from({ length: n }, (_, i) => 50 + 10 * Math.sin(i / 6));
const draw = (scripts, code, on = bars(wave(80)), more) => scripts.draw(scripts.save({ code }).id, on, more);

test('code is a plain file; earlier texts stay, also after removal, and numbers are not used twice', () => kept((scripts, dir) => {
  const a = scripts.save({ code: "indicator('甲');\nplot(close);" }); assert.equal(a.id, 'U01'); assert.equal(a.problem, null); assert.equal(readFileSync(join(dir, 'U01.js'), 'utf8'), a.code);
  const b = scripts.save({ id: 'U01', code: "indicator('乙');\nplot(open);" }); assert.equal(b.name, '乙'); assert.equal(b.old.length, 1); assert.equal(scripts.was('U01', b.old[0].file).code, a.code);
  scripts.remove('U01'); assert.equal(existsSync(join(dir, 'U01.js')), false); assert.ok(existsSync(join(dir, 'history/U01'))); assert.equal(scripts.list().length, 0); assert.equal(scripts.save({ code: b.code }).id, 'U02');
  for (const id of ['../x', 'U', 'history', undefined]) assert.throws(() => scripts.get(id)); assert.throws(() => scripts.was('U02', '../../x')); assert.throws(() => scripts.save({ code: '  ' }));
}));

test('a mistake is kept, named by its line, and does not run', () => kept(scripts => {
  for (const [code, line, words] of [["strategy('a');\nplot(clos);", 2, /没有 clos/], ["indicator('a');\n\nif (close[0] > 1 {", 3, /./], ["plot(close);", null, /第一行/], ["indicator('a');\nlong(3);", 2, /./]]) { const x = scripts.save({ code }); assert.match(x.problem, words, code); if (line) assert.equal(x.line, line, code); assert.equal(scripts.draw(x.id, bars(wave(30))).problem, x.problem); assert.equal(scripts.get(x.id).code, code); }
}));

test('an indicator only draws: it is not a strategy and gives no orders', () => kept(scripts => {
  scripts.save({ code: "indicator('线');\nplot(ta.sma(close, 5));" }); scripts.save({ code: "strategy('单');\neach(i => { if (i === 40) long(i); });" });
  assert.deepEqual(scripts.list().map(x => x.kind), ['indicator', 'strategy']); assert.deepEqual(scripts.engines().map(x => x.id), ['U02']);
}));

test('the code sees prices and nothing else', () => kept(scripts => {
  for (const name of ['process', 'require', 'fetch', 'setTimeout', 'globalThis.process', 'Date']) { const x = draw(scripts, `indicator('a');\nlog(typeof ${name});`); assert.equal(x.problem, undefined, name); assert.deepEqual(x.logs, ['undefined'], name); }
  for (const bad of ['Math.random()', "eval('1')", "new Function('return 1')()", "close.constructor.constructor('return process')()"]) assert.ok(scripts.save({ code: `indicator('a');\nlog(${bad});` }).problem, bad);
}));

test('code that never ends is stopped, and the next one runs', () => kept(scripts => {
  const before = PATIENCE.silent; PATIENCE.silent = 700; try { assert.ok(scripts.save({ code: "indicator('a');\nwhile (true) {}" }).problem); } finally { PATIENCE.silent = before; }
  assert.equal(scripts.save({ code: "indicator('b');\nplot(close);" }).problem, null);
}));

test('what is drawn follows the inputs and switches', () => kept(scripts => {
  const code = "indicator('a');\nconst n = input.number('n', '长度', 3, { min: 1, max: 50 }), on = input.switch('on', '气泡', true);\nplot(ta.sma(close, n), '均线');\nif (on) label(last, close[last], '右', { side: 'right' });\nif (!volume.some(v => v > 0)) log('没有量');", id = scripts.save({ code }).id, on = bars([1, 2, 3, 4, 5, 6]);
  const a = scripts.draw(id, on), b = scripts.draw(id, on, { params: { n: 2 }, switches: { on: false } });
  assert.deepEqual(a.plots[0].values, [null, null, 2, 3, 4, 5]); assert.deepEqual(b.plots[0].values, [null, 1.5, 2.5, 3.5, 4.5, 5.5]); assert.equal(a.labels[0].side, 'right'); assert.equal(a.labels[0].i, 5); assert.equal((b.labels || []).length, 0);
  assert.deepEqual(scripts.draw(id, bars([1, 2, 3], { volume: 0 })).logs, ['没有量']);
}));

test('orders become trades: next open, stop before target, turned round by the other side', () => {
  const s = stock('A', [[10, 10, 10, 10], [10, 10, 10, 10], [10, 13, 8, 11], [11, 11, 11, 11], [11, 11, 11, 11], [12, 12, 12, 12], [12, 12, 12, 12]]), run = orders => follow(s, 7, orders, Infinity, 0);
  const [both] = run([{ t: 1, side: 1, stop: 9, target: 12 }]); assert.equal(both.entryDay, 2); assert.equal(both.entry, 10); assert.equal(both.reason, '止损'); assert.equal(both.exit, 9); assert.equal(both.hit, false); assert.equal(both.known, 2);
  assert.equal(run([{ t: 1, side: 1, target: 12 }])[0].exit, 12); const turn = run([{ t: 1, side: 1 }, { t: 4, side: -1 }]); assert.equal(turn[0].reason, '反向信号'); assert.equal(turn[0].exitDay, 5); assert.equal(turn[0].exit, 12); assert.equal(turn[1].exit, undefined); assert.equal(turn[1].hit, undefined);
  assert.equal(run([{ t: 6, side: 1 }])[0].entry, undefined); assert.deepEqual(hold('A', run([{ t: 0, side: 1 }, { t: 1, side: 1 }, { t: 4, side: -1 }])).map(x => [x.side, x.entryDay]), [[1, 1], [-1, 5]]);
});

test('every template runs as it stands', () => kept(scripts => {
  for (const t of TEMPLATES) { const x = scripts.save({ code: t.code }); assert.equal(x.problem, null, t.name); assert.equal(x.kind, t.kind, t.name); assert.equal(scripts.draw(x.id, bars(wave(200))).problem, undefined, t.name); }
}));

test('a strategy written here is replayed, versioned and reported like any other; looking ahead is refused', async () => {
  const { get, post, close } = await serve();
  try {
    const good = (await post('script/save', { code: TEMPLATES.find(t => t.kind === 'strategy').code })).body.script, line = (await post('script/save', { code: "indicator('线');\nplot(close);" })).body.script;
    const { list, scripts } = (await get('strategies')).body; assert.ok(list.some(x => x.id === good.id)); assert.ok(!list.some(x => x.id === line.id)); assert.equal(scripts.length, 2);
    const day = '2024-05-17', report = await get(`report?id=${good.id}&day=${day}`); assert.equal(report.status, 200, report.body.error); assert.ok(report.body.trades !== 0);
    const next = await post('strategy/save', { id: good.id, params: { fast: 10, slow: 30 }, goal: {}, note: '快一点' }); assert.equal(next.status, 200, next.body.error);
    const cheat = (await post('script/save', { code: "strategy('偷看');\neach(i => { if (i + 5 < count && close[i + 5] > close[i] * 1.1) long(i); });" })).body.script, seen = await get(`report?id=${cheat.id}&day=${day}`); assert.notEqual(seen.status, 200); assert.match(seen.body.error, /当时还没有的数据/);
  } finally { await close(); }
});

test('bubbles that would cover each other are moved apart, the order stays', () => {
  const rows = [{ y: 100, h: 20 }, { y: 104, h: 20 }, { y: 300, h: 20 }, { y: 98, h: 20 }].map((r, k) => ({ ...r, k })), out = apart(rows).sort((a, b) => a.y - b.y);
  assert.deepEqual(out.map(r => r.k), [3, 0, 1, 2]); for (let i = 1; i < out.length; i++) assert.ok(out[i].y - out[i - 1].y >= 21.9); assert.equal(out[3].y, 300);
});

test('the editor colours the whole text and loses nothing; a new line follows the block', () => {
  for (const t of TEMPLATES) assert.equal(pieces(t.code).map(p => Array.isArray(p) ? p[1] : p.text ?? p).join(''), t.code, t.name);
  assert.equal(indent('  each(i => {'), '    '); assert.equal(indent('  plot(close);'), '  ');
});
