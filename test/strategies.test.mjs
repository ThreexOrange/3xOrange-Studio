import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from './helpers.mjs';

const { dir, get, post, close } = await serve(); test.after(close);
const { body: { dataset } } = await get('boot'), at = i => dataset.dates[i], near = (a, b, slack = 1e-3) => assert.ok(Math.abs(a - b) <= slack * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const journal = async type => (await get('journal' + (type ? '?type=' + type : ''))).body.entries;

test('the list, the report, the trades and the cases tell the same story', async () => {
  for (const day of [at(620), at(dataset.limit)]) {
    const [row] = (await get('briefs?ids=E02&day=' + day)).body.rows, r = (await get('report?id=E02&day=' + day)).body, t = (await get('report/trades?id=E02&day=' + day)).body, c = (await get('cases?id=E02&day=' + day)).body;
    near(row.net, r.money.final / r.money.start - 1); assert.equal(row.trades, r.trades.n); near(row.drawdown, r.money.equity.share); near(row.factor, r.money.factor);
    assert.deepEqual([row.n, row.hit, row.wrong, row.wait, row.miss, row.old], [r.detect.n, r.detect.hit, r.detect.wrong, r.detect.wait, r.detect.miss, r.detect.old]);
    assert.deepEqual([c.counts.hit, c.counts.false, c.counts.wait, c.counts.miss, c.counts.old], [r.detect.hit, r.detect.wrong, r.detect.wait, r.detect.miss, r.detect.old]);
    const over = t.rows.filter(x => x.exitDay !== null), held = t.rows.filter(x => x.exitDay === null); assert.equal(t.total, r.trades.n + r.trades.open); assert.equal(over.length, r.trades.n);
    near(over.reduce((a, x) => a + x.profit, 0), r.money.net); near(r.money.start + r.money.net + r.money.floating, r.money.final);
    assert.ok(held.every(x => x.profit === null && Number.isFinite(x.now) && x.why === '持有中'));
    assert.ok(r.charts.equity.days.every(d => d <= r.day)); near(r.charts.equity.equity.at(-1), r.money.final);
    for (const key of ['weekday', 'month']) assert.equal(r.charts[key].reduce((a, g) => a + g.n, 0), r.trades.n, key);
  }
});

test('a report with its own account says which numbers are not the standard ones', async () => {
  const plain = (await get('report?id=E02')).body, bold = (await get('report?id=E02&risk=0.02&start=50000')).body;
  assert.deepEqual(plain.options, plain.standard); assert.equal(bold.options.risk, 0.02); assert.equal(bold.money.start, 50000); assert.notEqual(bold.money.equity.share, plain.money.equity.share);
  const seen = ({ versions, ...rest }) => ({ ...rest, versions: versions.map(({ trades, net, r, ...v }) => v) }); assert.deepEqual(seen(bold.detect), seen(plain.detect), 'what was seen does not depend on the money'); assert.equal(plain.sealReached, true);
});

test('going forward one day at a time, a verdict only appears on the day it became known', async () => {
  const from = 560, to = 640, whole = (await get(`cases?id=E03&limit=1000&day=${at(to)}`)).body.rows, name = whole.find(x => x.kind === 'hit' && x.day > from && x.known < to), { id } = name;
  const look = async d => (await get(`signals?ids=E03&symbol=${id}&day=${at(d)}`)).body.strategies.E03, mine = s => s.marks.find(m => m.day === name.day && ['wait', 'hit', 'false'].includes(m.kind));
  assert.equal(mine(await look(name.day - 1)), undefined); assert.equal(mine(await look(name.day)).kind, 'wait'); assert.equal(mine(await look(name.known - 1)).kind, 'wait'); assert.equal(mine(await look(name.known)).kind, 'hit');
  const later = await look(to); assert.ok(later.trades.every(t => t.entryDay <= to && !(t.exitDay > to))); assert.ok(later.marks.filter(m => m.kind === 'miss').every(m => m.known <= to));
  assert.ok(later.today.n >= 0 && later.version === 'v2' && later.round >= 1);
});

test('jumping goes to the next signal and never past the seal', async () => {
  let day = 500; const seen = [];
  for (let i = 0; i < 4; i++) { const { found } = (await get(`next?ids=E02&day=${at(day)}`)).body; assert.ok(found.day > day && at(found.day) === found.date); seen.push(found.day); day = found.day; }
  const back = (await get(`next?ids=E02&way=-1&day=${at(day)}`)).body.found; assert.equal(back.day, seen.at(-2)); assert.equal((await get(`next?ids=E02&day=${dataset.dates.at(-1)}`)).body.found, null);
});

test('a version needs a reason, takes over on its day, and can be taken back but not erased', async () => {
  const old = (await get('strategy?id=E02')).body, base = { params: { ...old.versions[1].params, volume: 2.5 }, goal: old.versions[1].goal, exit: 'atr', every: 0 };
  assert.equal((await post('strategy/save', { id: 'E02', ...base })).status, 400);
  assert.equal((await post('strategy/save', { id: 'E02', ...base, params: old.versions[0].params, every: old.versions[0].every, exit: old.versions[0].exit, note: '没有改' })).status, 400, 'the same as v1');
  const from = 700, saved = await post('strategy/save', { id: 'E02', ...base, from: at(from), note: '量能提高到 2.5 倍' }); assert.equal(saved.status, 200); assert.equal(saved.body.name, 'v3');
  const now = (await get('strategy?id=E02')).body, before = (await get('strategy?id=E02&day=' + at(from - 1))).body; assert.equal(now.versions.length, 3); assert.equal(now.versions[now.now].name, 'v3'); assert.equal(before.versions[before.now].name, 'v2');
  assert.deepEqual([before.tally.n, before.tally.hit, before.tally.wrong], await (async () => { const { tally } = (await get('strategy?id=E02&day=' + at(from - 1))).body; return [tally.n, tally.hit, tally.wrong]; })());
  const { rows } = (await get('cases?id=E02&limit=1000')).body; for (const x of rows) if (x.kind !== 'miss' && x.kind !== 'old') assert.equal(x.v === 2, x.day >= from);
  assert.ok(rows.filter(x => x.kind === 'old').every(x => x.v !== x.by), 'a false alarm of another version');
  const line = (await journal('version')).find(e => e.strategy === 'E02' && e.name === 'v3'); assert.equal(line.note, '量能提高到 2.5 倍'); assert.equal(line.simulated, true); assert.match(line.rules, /^[0-9a-f]{12}$/);
  assert.equal((await post('strategy/remove', { id: 'E02', name: 'v1' })).status, 409); assert.equal((await post('strategy/remove', { id: 'E02', name: 'v3' })).status, 200);
  assert.equal((await get('strategy?id=E02')).body.versions.length, 2); assert.ok((await journal('version')).some(e => e.id === line.id), 'the line stays'); assert.equal((await journal('version-removed')).length, 1);
});

test('each version is computed once and written down once', async () => {
  const count = async () => (await journal('version')).length; await get('report?id=E01'); const n = await count(); await get('report?id=E01'); await get('strategy?id=E01&day=' + at(500)); assert.equal(await count(), n);
  const lines = readFileSync(join(dir, 'data', 'journal.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); assert.ok(lines.length >= n && lines.every(l => l.at && l.id && l.type));
});

test('a line of the journal can be withdrawn with a reason, once, and never disappears', async () => {
  const [entry] = await journal('version'); assert.equal((await post('void', { id: entry.id, reason: '' })).status, 400); assert.equal((await post('void', { id: entry.id, reason: '参数写错' })).status, 200);
  assert.equal((await post('void', { id: entry.id, reason: '再来' })).status, 409); assert.equal((await post('void', { id: 'nope', reason: 'x' })).status, 404); assert.ok((await journal('version')).some(e => e.id === entry.id));
  assert.equal((await post('note', { target: entry.id, text: '当时看错了列' })).status, 200); assert.equal((await journal('note'))[0].text, '当时看错了列');
});

test('risk of ruin is lowest with the smallest bet', async () => {
  const { body: r } = await get('ruin?id=E02&fall=0.2');
  assert.equal(r.stops, true); assert.equal(r.result.bands.length, 5); assert.ok(r.result.ruin >= 0 && r.result.ruin <= 1); const chance = r.ladder.map(x => x.ruin); assert.ok(chance.at(-1) > chance[0]); assert.equal(Math.min(...chance), chance[0]); // above the exposure limit a larger bet no longer adds risk
  assert.equal((await get('report?id=NO')).status, 404);
});

test('opening the seal needs a reason and is written down', async () => {
  const before = (await get('dataset')).body.dataset; assert.equal((await post('unseal', { reason: '' })).status, 400);
  const { body } = await post('unseal', { reason: '最终检验，参数已经冻结' }); assert.ok(body.dataset.limit > before.limit && body.dataset.limit === body.dataset.dates.length - 1);
  assert.equal((await journal('unseal')).length, 1); assert.equal((await post('unseal', { reason: '再来一次吧' })).status, 409);
  const r = (await get('report?id=E02')).body; assert.equal(r.unsealed, true); assert.ok(r.day > before.limit);
});
