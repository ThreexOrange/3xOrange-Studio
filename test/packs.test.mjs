import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../server/index.mjs';
import { serve } from './helpers.mjs';

const examples = [...readFileSync(join(ROOT, 'private/README.md'), 'utf8').matchAll(/```js\r?\n([\s\S]*?)```/g)].map(m => m[1]);      // the documented ones themselves
const rule = (id, body) => `{ id: '${id}', name: '${id}', test: ({ s, f, index }) => t => ${body} }`;
const FAULTY = `export default { strategies: [
  { id: 'E02', name: '重名', test: () => () => false }, { id: 'bad id', name: 'x', test: () => () => false }, { id: 'B01', name: '没有函数' },
  { id: 'B02', name: '参数不全', params: [{ id: 'a', value: 1 }], test: () => () => false }, { id: 'B03', name: '没有这种数据', needs: 'Z', test: () => () => false },
  { id: 'b04', name: '编号', run: () => ({}) }, { id: 'P02', name: '重名的引擎', run: () => ({}) }
] };`;
// Long and short, its own idea of being right, its own money, and a market nobody else may use.
const OWN = `const dates = []; for (let d = Date.UTC(2021, 0, 1); dates.length < 300; d += 864e5) if (new Date(d).getUTCDay() % 6) dates.push(new Date(d).toISOString().slice(0, 10));
const wave = shift => Float64Array.from(dates, (_, t) => 20 + 5 * Math.sin((t + shift) / 8));
const build = n => ({ id: 'wave', name: '波浪', kind: 'pack', version: 1, open: true, only: ['W1'], first: 'W1', start: 'BBB', dates: dates.slice(0, n), sources: ['K'], note: '三只', symbols: ['AAA', 'BBB', 'CCC'].map((id, k) => { const c = wave(k * 9).slice(0, n); return { id, name: id, day: Int32Array.from(c.keys()), o: c.map((x, t) => t ? c[t - 1] : x), h: c.map((x, t) => Math.max(x, c[t - 1] ?? x)), l: c.map((x, t) => Math.min(x, c[t - 1] ?? x)), c, v: c.map(() => 1e6), net: c.map((x, t) => t ? (x - c[t - 1]) * 1e6 : 0) }; }) });
export default { name: '波浪', markets: [{ id: 'wave', name: '波浪', note: '三只', available: () => true, open({ cache, tell }) {
  let market = null, busy = { text: '正在读数据', share: 0.5 }; globalThis.__wave = n => { market = build(n); busy = null; tell(n < 300 ? 'market' : 'dataset', { ready: true, days: n }); };
  return { market: () => market, busy: () => busy, close() { globalThis.__closed = true; } };
} }], strategies: [{ id: 'W1', name: '跟着浪走', goal: [{ id: 'more', name: '之后', value: 2, min: 1, max: 9, step: 1 }], legend: { goal: '之后 {more} 天还在走' }, params: [{ id: 'min', name: '至少连着', value: 2, min: 1, max: 9, step: 1 }], versions: [{ name: 'v1' }, { name: 'v2', params: { min: 3 }, note: '再等一天' }], near: 0, money: { start: 1000 },
  available: market => market.symbols[0].net ? 'ready' : 'missing',
  run({ market, version, fromDay = 0, toDay, start = 1000, close }) {
    const triggers = [], moves = [], trades = [], days = [], equity = [], balance = []; let money = start;
    for (const s of market.symbols) for (let t = 10, n = 0, way = 0; t <= toDay; t++) {
      const now = Math.sign(s.net[t]); n = now === way ? n + 1 : 1; way = now; if (n !== version.params.min) continue;
      const known = t + version.goal.more <= toDay, hit = known ? Array.from({ length: version.goal.more }, (_, k) => Math.sign(s.net[t + 1 + k])).every(x => x === way) : null; triggers.push({ id: s.id, t, day: t, side: way, rev: 1, hit, known: known ? t + version.goal.more : Infinity });
      if (t + 1 <= toDay && t >= fromDay) trades.push({ id: s.id, side: way, signal: t, entryDay: t + 1, entry: s.o[t + 1], ...(t + 6 <= toDay && { exitDay: t + 6, exit: s.o[t + 6] }) });
    }
    for (const s of market.symbols) for (let t = 10, a = 10; t <= toDay; t++) if (Math.sign(s.net[t]) !== Math.sign(s.net[a])) a = t; else if (t - a === 4) moves.push({ id: s.id, t: a, day: a, end: t, known: t, side: Math.sign(s.net[t]) });
    for (const x of trades) x.profit = x.exit ? 100 * x.side * (x.exit / x.entry - 1) : 0;
    for (let d = fromDay; d <= toDay; d++) { money += trades.filter(x => x.exitDay === d).reduce((a, x) => a + x.profit, 0); days.push(d); equity.push(money); balance.push(money); }
    return { triggers, moves, book: { start, days, equity, balance, gross: days.map(() => 0.1), book: trades }, explain: x => ({ tag: '第 ' + x.t + ' 天', note: '浪' }), skill: d => ({ n: d, right: 0.6, base: 0.5, auc: 0.6 }) };
  } }] };`;

const warned = [], { warn } = console; console.warn = text => warned.push(text);
const { get, post, close } = await serve({ packs(dir) {
  const put = (name, code) => { mkdirSync(join(dir, name), { recursive: true }); writeFileSync(join(dir, name, 'index.mjs'), code); };
  ['example-rule', 'example-engine', 'example-market'].forEach((name, i) => put(name, examples[i]));
  put('peeking', `export default { strategies: [ ${rule('X01', 's.c[t] > f.hi20[t] && s.c[t + 3] > s.c[t]')}, ${rule('X02', 's.c[t] > f.hi20[t] && !(s.c[t + 1] < s.c[t])')}, ${rule('X03', 's.c[t] > f.hi20[t] && !(index.level[s.day[t] + 1] < index.level[s.day[t]])')}, ${rule('X04', 's.c[t] > f.hi20[t] && index.ret20[s.day[t]] > 0')},
    { id: 'X05', name: '引擎偷看', run: ({ market, toDay }) => ({ signals: market.symbols.flatMap(s => { const out = []; for (let t = 130; s.day[t] <= toDay; t += 40) if (s.c[t + 5] > s.c[t] * 1.1) out.push({ s, t, day: s.day[t] }); return out; }) }) },
    { id: 'X06', name: '交易不全', run: ({ market }) => ({ signals: [{ s: market.symbols[0], t: 200, day: 200 }], trades: [{ id: market.symbols[0].id, signal: 200 }] }) }, { id: 'X07', name: '什么都没有', run: () => ({}) },
    { id: 'X08', name: '买了不卖', run: ({ market, toDay, kit }) => { const all = market.symbols.map(s => ({ s, t: kit.barAt(s, 300, 0) })).filter(x => x.t >= 0); return { signals: all.map(x => ({ ...x, day: 300 })), trades: all.filter(({ s, t }) => s.day[t + 1] <= toDay).map(({ s, t }) => ({ id: s.id, signal: 300, entryDay: s.day[t + 1], entry: s.o[t + 1] })) }; } } ] };`);
  put('faulty', FAULTY); put('zz', `throw new Error('坏的');`); put('wave', OWN);
} }); console.warn = warn; test.after(close);
const list = async () => (await get('strategies')).body.list, state = async id => (await list()).find(x => x.id === id)?.state, lines = async () => (await get('journal?type=version')).body.entries;

test('three documented examples load, and faulty packs say why they are left out', async () => {
  assert.equal(examples.length, 3); assert.equal(warned.length, 8, warned.join('\n'));
  for (const word of ['已经有了', '编号要写成', '需要 name 和 test', '需要 value', 'needs 只能是', '坏的']) assert.ok(warned.some(w => w.includes(word)), word);
  assert.equal((await list()).filter(x => x.id === 'P02').length, 1); for (const id of ['P01', 'P02']) assert.equal(await state(id), 'ready'); assert.equal(await state('W1'), 'missing', 'the demo market has no flow');
});

test('a rule of a pack goes through the same steps as a built-in one', async () => {
  const mine = (await list()).find(x => x.id === 'P01'); assert.equal(mine.pack, '我的策略'); assert.equal(mine.versions, 2); assert.equal('test' in mine || 'code' in mine || 'run' in mine, false);
  const r = (await get('report?id=P01')).body; assert.ok(r.detect.n > 20 && r.trades.n > 10);
  const { rules } = (await get('journal')).body, line = (await lines()).find(x => x.strategy === 'P01'); assert.equal(line.rules, rules.P01); assert.notEqual(rules.P01, rules.E02);
});

test('an engine of a pack only says when and at what price, the rest is filled in', async () => {
  const r = (await get('report?id=P02')).body, t = (await get('report/trades?id=P02')).body, d = (await get('strategy?id=P02')).body, over = t.rows.filter(x => x.exitDay !== null);
  assert.deepEqual(d.versions.map(v => [v.name, v.params.top]), [['v1', 3], ['v2', 5]]); assert.ok(r.detect.n > 200 && r.detect.hit > 0 && r.detect.old > 0); assert.equal(over.length, r.trades.n); assert.equal(r.ownBook, false); assert.equal(r.stops, false);
  assert.ok(over.every(x => x.hold >= 1 && x.up >= x.gain - 0.003 && x.dip <= x.gain + 0.003 && Math.abs(x.exit / x.entry - 1 - x.gain) < 1e-5)); assert.ok(over.every(x => x.why === '拿满一个月'));
  const kept = (await get('report/trades?id=X08&weight=0.005')).body.rows, gone = kept.filter(x => x.exitDay !== null); assert.ok(gone.length > 3 && kept.length > gone.length * 3 && gone.every(x => x.why === '停止交易，按最后价结算') && kept.every(x => x.exitDay !== null || x.why === '持有中'));
  assert.ok(Math.abs(over.reduce((a, x) => a + x.profit, 0) - r.money.net) < 1); assert.equal((await get('ruin?id=P02')).body.ladder, null, 'no stop, no ladder');
});

test('a strategy that uses later bars is refused and leaves no record', async () => {
  const before = (await lines()).length;
  for (const id of ['X01', 'X02', 'X03', 'X05']) { const { status, body } = await get('report?id=' + id); assert.equal(status, 400, id); assert.match(body.error, /当时还没有的数据/); }
  assert.match((await get('report?id=X06')).body.error, /交易记录不完整/); assert.match((await get('report?id=X07')).body.error, /没有返回 signals/); assert.equal((await lines()).length, before);
  assert.equal((await get('report?id=X04')).status, 200, 'the index up to that day is fine');
});

test('a plain overlay returns lines and marks for the bars it was given', async () => {
  const { overlays, dataset } = (await get('boot')).body, day = dataset.dates[500]; assert.ok(overlays.some(o => o.id === 'my-average'));
  const bars = (await get('candles?symbol=D001&day=' + day)).body.bars, { lines: drawn, marks } = (await get('overlay?id=my-average&symbol=D001&day=' + day)).body;
  assert.equal(drawn[0].points.length, bars.length - 19); assert.equal(drawn[0].points.at(-1).time, bars.at(-1)[0]); assert.ok(Array.isArray(marks));
});

test('a market of a pack opens when it is ready and asks for a run like any real data', async () => {
  assert.equal((await post('dataset', { id: 'my-market' })).status, 409); await new Promise(ok => setTimeout(ok, 120));
  const { status, body: { dataset, datasets } } = await post('dataset', { id: 'my-market' }); assert.equal(status, 200); assert.equal(dataset.symbols.length, 3); assert.equal(dataset.limit, 399); assert.equal(datasets.find(x => x.id === 'my-market').note, '三只编出来的股票');
  assert.equal(await state('P02'), 'locked'); assert.equal((await get('report?id=P02')).status, 409); assert.equal((await post('strategy/run', { id: 'P02' })).status, 200); assert.ok((await get('report?id=P02')).body.detect.n > 10);
});

test('a market for one strategy: long and short, its own money, and it grows', async () => {
  const waits = await post('dataset', { id: 'wave' }); assert.equal(waits.status, 409); assert.match(waits.body.error, /正在读数据/);
  globalThis.__wave(200); const { body: { dataset } } = await post('dataset', { id: 'wave' }); assert.equal(dataset.limit, 199); assert.equal(dataset.first, 'W1'); assert.equal(await state('E02'), 'other'); assert.equal(await state('W1'), 'ready', 'an open market needs no asking');
  assert.equal((await get('candles?symbol=BBB')).body.bars[5].length, 7, 'the net flow comes along');
  const r = (await get('report?id=W1')).body; assert.equal(r.ownBook, true); assert.equal(r.money.start, 1000); assert.ok(r.trades.long.n > 5 && r.trades.short.n > 5); assert.equal(r.skill.n, 199); assert.ok(Math.abs(r.money.start + r.money.net - r.money.final) < 1e-3);
  assert.equal((await get('report?id=E02')).status, 409);
  const s = (await get('signals?ids=W1&symbol=BBB&day=' + dataset.dates[150])).body.strategies.W1; assert.ok(s.marks.some(m => m.side === -1 && m.kind === 'hit') && s.marks.every(m => m.day <= 150)); assert.equal(s.marks.find(m => m.kind === 'hit').note, '浪');
  // A version of its own from a later day: its book starts with what the one before it left.
  const from = dataset.dates[120]; assert.equal((await post('strategy/save', { id: 'W1', params: { min: 6 }, goal: { more: 2 }, from, note: '再晚一点' })).status, 200);
  const later = (await get('report?id=W1')).body, early = (await get('report?id=W1&day=' + dataset.dates[119])).body; assert.deepEqual(new Set((await get('report/trades?id=W1')).body.rows.map(x => x.v)), new Set(['v2', 'v3'])); assert.ok(later.money.final !== r.money.final && early.money.final > 0); const { counts } = (await get('cases?id=W1')).body; assert.ok(counts.miss > 0 && early.detect.miss === 0, 'waiting six days is too late');
  globalThis.__wave(300); const grown = (await get('dataset')).body.dataset; assert.equal(grown.limit, 299); const longer = (await get('report?id=W1&day=' + dataset.dates[199])).body; assert.equal(longer.detect.n, later.detect.n); assert.ok((await get('report?id=W1')).body.detect.n > later.detect.n);
});
