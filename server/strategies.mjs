// Strategies as things with a history. Each one has versions, every version is in force from its
// own day on, and together they give one blind record: what was said when, and what became of it.
// Everything is computed once up to the seal and then cut at the day being asked about.
import { FAMILIES, availability, looksAhead, settings } from '../core/signals.mjs';
import { AIMS, GOAL, compose, mark, outcome, play, rises, tally } from '../core/blind.mjs';
import { EXITS, gone, runTrade } from '../core/trades.mjs';
import { account, ruin } from '../core/portfolio.mjs';
import { report } from '../core/report.mjs';
import { barAt, marketIndex, prepare } from '../core/market.mjs';
import { hash, mean } from '../core/math.mjs';
import { fail, rules, stockOf } from './research.mjs';

const CYCLES = [0, 21, 63, 126, 252];
export const TARGET = [{ id: 'days', name: '期限', value: GOAL.days, min: 5, max: 250, step: 5, unit: '个交易日内' }, { id: 'times', name: '最高涨到', value: GOAL.times, min: 1.02, max: 10, step: 0.01, unit: '倍' }];
const number = (v, lo, hi, d) => v === null || v === '' || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
const fit = (specs, given = {}) => Object.fromEntries(specs.map(p => [p.id, number(given[p.id], p.min, p.max, p.value)]));
const aheadOf = (x, { id, day }, market) => `${x.id} 用到了当时还没有的数据（${id}，${market.dates[day]}），结果不可信，没有登记。`;
const round = (x, k = 5) => Number.isFinite(x) ? Number(x.toPrecision(k)) : null;
// What an engine from a pack may use: packs live outside this folder and import nothing from it.
const KIT = { rises, outcome, marketIndex, barAt };
// A pack only has to say when, at what price and which way; the rest of a trade follows from the bars.
// A stock that stopped trading for good is settled at its last price.
function complete(market, x, t, lastDay) {
  const s = market.byId.get(t.id); if (s && !t.status && !Number.isFinite(t.exitDay) && gone(s, lastDay)) { const k = s.c.length - 1; t = { ...t, exitDay: s.day[k], exit: s.c[k], reason: '停止交易，按最后价结算' }; }
  const side = t.side || 1, over = t.status ? t.status === 'closed' : Number.isFinite(t.exitDay), exitDay = t.exitDay ?? lastDay, signal = t.signal ?? t.signalDay, last = s && !over ? s.c[barAt(s, lastDay, 400)] : t.exit, gain = t.gain ?? side * (last / t.entry - 1);
  if (!s || ![signal, t.entryDay, t.entry, gain].every(Number.isFinite)) throw fail(`${x.id} 的交易记录不完整：每笔要有 id、signal、entryDay、entry，平仓的还要 exitDay 和 exit`);
  let { up, dip } = t;
  if (up === undefined || dip === undefined) { let top = t.entry, low = t.entry; for (let d = t.entryDay; d <= exitDay; d++) { const k = s.at[d]; if (k >= 0) { top = Math.max(top, s.h[k]); low = Math.min(low, s.l[k]); } } up = side > 0 ? top / t.entry - 1 : 1 - low / t.entry; dip = side > 0 ? low / t.entry - 1 : 1 - top / t.entry; }
  return { ...t, side, signal, signalDay: t.signalDay ?? signal, exitDay, gain, up, dip, status: over ? 'closed' : 'open', hold: t.hold ?? exitDay - t.entryDay + 1, reason: t.reason || (over ? '卖出' : '持有中'), fills: t.fills || (over ? [{ day: exitDay, price: t.entry * (1 + side * gain), part: 1 }] : []) };
}
const filled = (market, x, book, lastDay) => book && { skipped: 0, ...book, book: book.book.map(t => complete(market, x, t, lastDay)) };
// An engine sees every bar at once, so it is asked again without the later ones, as of the busiest day
// of each half: what it had said by then must come out the same. A spot check, not a proof. A market
// that comes with its pack is left alone.
function changesWithTheFuture(market, x, version, whole, lastDay) {
  if (market.open) return null;
  const said = r => new Map((r.triggers || r.signals).map(q => [`${q.id ?? q.s.id} ${q.day} ${q.side || 1}`, { id: q.id ?? q.s.id, day: q.day }])), now = said(whole), count = new Map(); for (const { day } of now.values()) count.set(day, (count.get(day) || 0) + 1);
  const busiest = (from, to) => [...count].filter(([d]) => d >= from && d < to).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0], upTo = (s, day) => { let n = s.day.length; while (n && s.day[n - 1] > day) n--; return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, ArrayBuffer.isView(v) && v.length === s.day.length ? v.subarray(0, n) : v])); };
  for (const day of [busiest(60, lastDay / 2), busiest(lastDay / 2, lastDay)]) {
    if (day === undefined) continue;
    const early = x.run({ market: prepare({ ...market, symbols: market.symbols.map(s => upTo(s, day)).filter(s => s.day.length) }), version, toDay: day, kit: KIT }); if (early.busy) continue;
    const then = said(early); for (const [k, q] of then) if (!now.has(k)) return q; for (const [k, q] of now) if (q.day <= day && !then.has(k)) return q;
  }
  return null;
}
const grown = (book, k) => k === 1 ? book : { ...book, start: book.start * k, equity: book.equity.map(x => x * k), balance: book.balance.map(x => x * k), book: book.book.map(t => ({ ...t, profit: t.profit * k })) };
const thin = (a, n = 160) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round(i * (a.length - 1) / (n - 1))]);

export function createStrategies({ datasets, journal, state, engines = [], scripts }) {
  // Strategies written in the studio come and go while it runs, so the list is asked for each time.
  const all = () => [...FAMILIES.map(f => ({ ...f, kind: 'rule', goal: TARGET, exits: EXITS, cycles: f.params.length ? CYCLES : [0] })), ...[...engines, ...scripts?.engines() || []].map(e => ({ goal: TARGET, params: [], cycles: [0], needs: 'K', idea: '', ...e, kind: 'engine' }))];
  const find = id => all().find(x => x.id === id) || (() => { throw fail('没有这个策略', 404); })();
  const stateOf = (market, x) => market.only && !market.only.includes(x.id) ? 'other' : x.kind === 'rule' ? availability(market, x.id) : x.available?.(market) ?? 'ready';
  const sign = x => x.kind === 'rule' ? rules()[x.id] : hash(rules().all + (x.code || '')).toString(36);

  // ---------- versions ----------
  const key = (market, id) => `versions:${market.id}:${id}`;
  const shape = (x, v) => ({ name: v.name, from: v.from || null, params: x.kind === 'rule' ? settings(x.id, v.params) : fit(x.params, v.params), goal: fit(x.goal, v.goal), exit: x.exits ? (x.exits.some(e => e.id === v.exit) ? v.exit : x.exits[0].id) : null, every: x.cycles.includes(Number(v.every)) ? Number(v.every) : x.cycles[0], aim: AIMS[v.aim] ? v.aim : 'even', note: v.note || '', at: v.at || null });
  const built = x => x.versions || [{ name: 'v1', note: '固定参数' }, ...(x.cycles.length > 1 ? [{ name: 'v2', every: 63, note: '每 63 个交易日用已经揭晓的结果重新选一次参数' }] : [])];
  // Built-in versions apply to all of history; the ones made here may start on a replay date.
  const versions = (market, x) => [...built(x).map(v => ({ ...shape(x, v), own: false })), ...(state.get(key(market, x.id)) || []).map(v => ({ ...shape(x, v), own: true }))].map(v => ({ ...v, day: v.from ? datasets.dayOf(market, v.from) : 0 }));
  const core = v => [v.params, v.goal, v.exit, v.every, v.aim];
  const runId = (market, x, v) => 'v' + hash(JSON.stringify([market.id, market.version || 0, sign(x), x.id, ...core(v)])).toString(36);
  const known = id => journal.list('version').some(e => e.run === id);
  // On real data a version is only computed once somebody asked for it, and then it is on record.
  const locked = (market, x) => market.kind !== 'demo' && !market.open && versions(market, x).some(v => !known(runId(market, x, v)));

  // ---------- computing ----------
  const runs = new Map(), records = new Map(), latest = new Map(), broken = new Map(), keep = (map, id, value, n) => { map.delete(id); map.set(id, value); while (map.size > n) map.delete(map.keys().next().value); return value; };
  function solve(market, x, v, lastDay) {
    const id = runId(market, x, v) + ':' + lastDay;
    if (runs.has(id)) return keep(runs, id, runs.get(id), 48);
    let r;
    if (x.kind === 'rule') {
      r = play(market, x.id, v, { lastDay });
      const ahead = looksAhead(market, x.id, v.params, r.signals);
      if (ahead) throw fail(aheadOf(x, ahead, market));
      r.trades = r.signals.map(q => ({ ...runTrade(q.s, q.t, v.exit, { lastDay }), signal: q.day, rev: q.rev })).filter(t => t.status === 'closed' || t.status === 'open');
    } else {
      r = x.run({ market, version: v, toDay: lastDay, kit: KIT });
      if (r?.busy) return r; if (!r?.triggers && !r?.signals) throw fail(`${x.id} 的 run 没有返回 signals 或 triggers`);
      const ahead = changesWithTheFuture(market, x, v, r, lastDay); if (ahead) throw fail(aheadOf(x, ahead, market));
      r.triggers ||= r.signals.map(q => ({ id: q.s.id, t: q.t, day: q.day, side: 1, rev: q.rev || 1, tag: q.tag, until: q.until, ...outcome(q.s, q.t, v.goal, { lastDay }) }));
      r.moves ||= market.symbols.flatMap(s => rises(s, v.goal, { lastDay }));
      mark(r.moves, r.triggers, x.near); r.rounds ||= [{ n: 1, day: 0, params: v.params, first: true }]; r.checks ||= []; r.sets ||= 1; r.trades = (r.trades || r.book?.book || []).map(t => complete(market, x, t, lastDay)); r.book = filled(market, x, r.book, lastDay);
    }
    if (!known(runId(market, x, v))) journal.add('version', { run: runId(market, x, v), dataset: market.id, datasetName: market.name, simulated: market.kind === 'demo', version: market.version || 0, rules: sign(x), strategy: x.id, strategyName: x.name, name: v.name, from: v.from, spec: { params: v.params, goal: v.goal, exit: v.exit, every: v.every, aim: v.aim }, period: [market.dates[0], market.dates[lastDay]], note: v.note, outcome: { triggers: r.triggers.length, trades: r.trades.length } });
    r.market = market;
    return keep(runs, id, r, 48);
  }
  // The money side. A strategy with its own book runs once per stretch of days, one version after
  // the other, each starting with what the one before left; the others share one account.
  function money(entry, options = {}) {
    const { market, x, list, runs: own, record, lastDay } = entry, set = { risk: number(options.risk, 0.0005, 0.1, 0.005), maxWeight: number(options.weight, 0.005, 1, x.money?.maxWeight ?? 0.2), maxGross: number(options.gross, 0.1, 4, 1), start: number(options.start, 100, 1e9, x.money?.start ?? 100000) }, id = JSON.stringify(set);
    if (entry.books.has(id)) return entry.books.get(id);
    let book;
    if (own.at(-1).book) {
      const cuts = []; for (let d = 0; d <= lastDay; d++) { const i = record.inForce(d); if (cuts.at(-1)?.i !== i) cuts.push({ i, from: d }); }
      if (cuts.length === 1) { const { i } = cuts[0], whole = own[i].book; book = grown({ ...whole, book: whole.book.map(t => ({ ...t, v: i })) }, set.start / whole.start); }
      else {
        book = { start: set.start, days: [], equity: [], balance: [], gross: [], book: [], skipped: 0 }; let cash = book.start;
        cuts.forEach(({ i, from }, k) => { const toDay = (cuts[k + 1]?.from ?? lastDay + 1) - 1, part = filled(market, x, x.run({ market, version: list[i], fromDay: from, toDay, start: cash, close: k < cuts.length - 1, kit: KIT }).book, toDay); for (const f of ['days', 'equity', 'balance', 'gross']) book[f].push(...part[f]); book.book.push(...part.book.map(t => ({ ...t, v: i }))); cash = part.equity.at(-1) ?? cash; });
      }
    } else book = account(market, record.trades, set);
    entry.books.set(id, book); if (entry.books.size > 12) entry.books.delete(entry.books.keys().next().value);
    return book;
  }
  function open(market, id, { ask = false } = {}) {
    const x = find(id), st = stateOf(market, x);
    if (st !== 'ready') return { x, st, busy: x.problem && { text: x.problem } };
    if (!ask && locked(market, x)) return { x, st: 'locked' };
    // A market that grows from day to day is handed out anew each time; what was worked out for the old one can go.
    if (latest.get(market.id) !== market) { latest.set(market.id, market); for (const map of [runs, records]) for (const [k, r] of map) if (r.market?.id === market.id && r.market !== market) map.delete(k); }
    const list = versions(market, x), lastDay = datasets.limit(market), rid = JSON.stringify([list.map(v => [runId(market, x, v), v.day]), lastDay]);
    if (records.has(rid)) return keep(records, rid, records.get(rid), 12);
    // Code written here may still go wrong on some stock. That is its own trouble, not the chart's.
    let own; if (broken.has(rid)) return { x, st: 'broken', busy: { text: broken.get(rid) } };
    try { own = list.map(v => solve(market, x, v, lastDay)); } catch (error) { if (!x.script || !error.status) throw error; keep(broken, rid, error.message, 40); return { x, st: 'broken', busy: { text: error.message } }; }
    const busy = own.find(r => r.busy);
    if (busy) return { x, st: 'busy', busy: busy.busy };
    const record = compose(list, own, { near: x.near }), entry = { market, x, st, list, runs: own, record, lastDay, books: new Map(), alone: new Map() };
    const by = rows => { const m = new Map(); for (const r of rows) { const a = m.get(r.id); if (a) a.push(r); else m.set(r.id, [r]); } return m; };
    entry.at = { triggers: by(record.triggers), moves: by(record.moves.filter(m => !m.caught)), old: by(record.old), trades: by(record.trades) };
    return keep(records, rid, entry, 12);
  }
  const need = (market, id) => { const e = open(market, id); if (e.st !== 'ready') throw fail({ locked: '这个策略还没有在这个数据集上运行', busy: '还在计算', missing: '这个数据集缺少需要的数据', other: '这个策略不用在这个数据集上', broken: e.busy?.text }[e.st] || '这个策略的代码有错误', 409); return e; };
  const about = ({ x, st, busy }) => ({ id: x.id, name: x.name, idea: x.idea, kind: x.kind, pack: x.pack || null, needs: x.needs, proxy: !!x.proxy, state: st, busy: busy || (st === 'broken' ? { text: x.problem } : null), script: !!x.script, switches: x.switches?.length ? x.switches : null, params: x.params, goal: x.goal, exits: x.exits?.map(({ id, name, note }) => ({ id, name, note })) || null, cycles: x.cycles, legend: x.legend || null });

  // ---------- answers ----------
  const kindOf = (r, d) => r.known > d || r.hit === null ? 'wait' : r.hit ? 'hit' : 'false';
  function present(entry, x, d) {
    const kind = kindOf(x, d), more = entry.runs[x.v].explain?.(x);
    return { id: x.id, day: x.day, side: x.side || 1, kind, known: kind === 'wait' ? null : x.known, v: x.v, rev: x.rev, tag: more?.tag || x.tag || null, note: more?.note || x.note || null, cured: kind === 'false' ? entry.record.cured(x, d) : null };
  }
  const lastClose = market => (id, d) => { const s = market.byId.get(id), t = s ? barAt(s, d, 400) : -1; return t >= 0 ? s.c[t] : NaN; };
  // How far the price got after the signal, in the direction of the signal.
  function reach(market, x, d, days) {
    const s = market.byId.get(x.id), e = x.t + 1; if (!s || !(e < s.c.length) || s.day[e] > d) return null;
    let top = -Infinity, low = Infinity; for (let k = e; k < s.c.length && s.start[k] === s.start[e] && s.day[k] <= Math.min(d, s.day[e] + days - 1); k++) { top = Math.max(top, s.h[k]); low = Math.min(low, s.l[k]); }
    return x.side === -1 ? 1 - low / s.o[e] : top / s.o[e] - 1;
  }
  // What a book has come to by day `d`.
  function sums(book, d) {
    const n = book.days.findLastIndex(q => q <= d) + 1, done = book.book.filter(q => q.status === 'closed' && q.exitDay <= d), won = done.reduce((a, q) => a + Math.max(0, q.profit), 0), lost = done.reduce((a, q) => a + Math.min(0, q.profit), 0), rs = done.map(q => q.r).filter(Number.isFinite); let top = book.start, fall = 0;
    for (let k = 0; k < n; k++) { top = Math.max(top, book.equity[k]); fall = Math.max(fall, 1 - book.equity[k] / top); }
    return { trades: done.length, net: n ? round(book.equity[n - 1] / book.start - 1) : null, factor: lost < 0 ? round(won / -lost) : null, drawdown: round(fall), r: rs.length ? round(rs.reduce((a, b) => a + b, 0) / rs.length) : null, curve: thin(book.equity.slice(0, n).map((v, k) => [book.days[k], round(v / book.start)])) };
  }
  function summary(entry, i, d) {
    const { market, list, runs: own, lastDay } = entry;
    if (!entry.alone.has(i)) { const r = own[i]; entry.alone.set(i, { record: { triggers: r.triggers, moves: mark(r.moves.map(m => ({ ...m })), r.triggers, entry.x.near), old: [] }, book: r.book || account(market, r.trades.filter(t => t.entryDay <= lastDay), entry.x.money) }); }
    const { record, book } = entry.alone.get(i), t = tally(record, d);
    return { name: list[i].name, ...t, precision: round(t.precision), recall: round(t.recall), ...sums(book, d) };
  }

  return {
    has: id => all().some(x => x.id === id),
    list: market => all().map(x => { const v = versions(market, x), st = stateOf(market, x); return { ...about({ x, st: st === 'ready' && locked(market, x) ? 'locked' : st }), versions: v.length, now: v.at(-1).name }; }),
    get(market, id, day) {
      const e = open(market, id), list = versions(market, e.x), base = { ...about(e), day, versions: list };
      if (e.st !== 'ready') return base;
      const now = e.record.inForce(day), t = tally(e.record, day), rounds = e.runs[now].rounds.filter(r => r.day <= day);
      return { ...base, now, tally: { ...t, precision: round(t.precision), recall: round(t.recall) }, stats: list.map((_, i) => summary(e, i, day)), today: e.record.triggers.filter(x => x.day === day).slice(0, 300).map(x => ({ id: x.id, name: market.byId.get(x.id)?.name || x.id, side: x.side || 1, tag: e.runs[x.v].explain?.(x).tag || x.tag || null })), rounds: rounds.map(r => ({ n: r.n, day: r.day, params: r.params, score: round(r.score), before: round(r.before), hit: r.hit ?? null, wrong: r.wrong ?? null, note: r.note || null, result: r.result?.(day) || null })), checks: e.runs[now].checks.filter(c => c.day <= day).length, sets: e.runs[now].sets, next: list[now].every ? e.runs[now].checks.find(c => c.day > day)?.day ?? null : null };
    },
    // The few numbers a list shows, one strategy at a time so that a long list fills up as it goes.
    brief(market, id, day) {
      const e = open(market, id); if (e.st !== 'ready') return { id, state: e.st, busy: e.busy || null };
      const t = tally(e.record, day), s = sums(money(e), day), now = e.record.inForce(day);
      return { id, state: 'ready', version: e.list[now].name, versions: e.list.length, round: e.runs[now].rounds.findLast(r => r.day <= day).n, rounds: e.runs[now].rounds.length > 1, ...t, precision: round(t.precision), recall: round(t.recall), today: e.record.triggers.filter(x => x.day === day).length, ...s, net: s.net ?? 0, curve: thin(s.curve, 60).map(p => p[1]) };
    },
    // Marks for one stock as they stood at the end of `day`, for each strategy on the chart.
    marks(market, ids, symbol, day) {
      const s = stockOf(market, symbol);
      return Object.fromEntries(ids.map(id => {
        const e = open(market, id), head = { id, name: e.x.name, state: e.st, busy: e.busy || null, legend: e.x.legend || null }; if (e.st !== 'ready') return [id, head];
        const { record, list } = e, now = record.inForce(day), rows = [];
        for (const x of e.at.triggers.get(s.id) || []) if (x.day <= day) rows.push(present(e, x, day));
        for (const m of e.at.moves.get(s.id) || []) if (m.known <= day) rows.push({ day: m.day, end: m.end === undefined ? null : s.day[m.end], side: m.side || 1, kind: 'miss', known: m.known });
        for (const x of e.at.old.get(s.id) || []) if (x.known <= day) rows.push({ day: x.day, side: x.side || 1, kind: 'old', known: x.known, v: x.v, by: x.by });
        const trades = (e.at.trades.get(s.id) || []).filter(t => t.entryDay <= day).map(t => { const over = t.status === 'closed' && t.exitDay <= day; return { side: t.side || 1, entryDay: t.entryDay, entry: round(t.entry, 7), stop: t.risk ? round(t.stop ?? t.entry - (t.side || 1) * t.risk, 7) : null, target: t.target ? round(t.target, 7) : null, exitDay: over ? t.exitDay : null, exit: over ? round(t.entry * (1 + (t.side || 1) * t.gain), 7) : null, gain: over ? round(t.gain) : null, r: over ? round(t.r) : null, why: over ? t.reason : null, tag: t.tag || null }; });
        const today = record.triggers.filter(x => x.day === day), t = tally(record, day, s.id);
        return [id, { ...head, version: list[now].name, round: e.runs[now].rounds.findLast(r => r.day <= day).n, rounds: e.runs[now].rounds.length > 1, names: list.map(v => v.name), goal: list[now].goal, tally: t, all: tally(record, day), marks: rows.sort((a, b) => a.day - b.day), trades, today: { n: today.length, first: today.slice(0, 6).map(x => x.id) } }];
      }));
    },
    cases(market, id, day, { kind, limit = 200, symbol } = {}) {
      const e = need(market, id), { record, list } = e, counts = { wait: 0, hit: 0, false: 0, miss: 0, old: 0 }, out = [], mine = r => !symbol || r.id === symbol, add = (k, x) => { counts[k]++; if (!kind || kind === k) out.push([k, x]); };
      for (const x of record.triggers) if (x.day <= day && mine(x)) add(kindOf(x, day), x);
      for (const m of record.moves) if (!m.caught && m.known <= day && mine(m)) add('miss', m);
      for (const x of record.old) if (x.known <= day && mine(x)) add('old', x);
      const rows = out.sort(([, a], [, b]) => b.day - a.day || (a.id < b.id ? -1 : 1)).slice(0, Math.min(1000, limit)), far = list.at(-1).goal.days;
      const tell = ([k, x]) => k === 'miss' ? { id: x.id, day: x.day, side: x.side || 1, kind: k, known: x.known, size: x.size ?? null } : k === 'old' ? { id: x.id, day: x.day, side: x.side || 1, kind: k, known: x.known, v: x.v, by: x.by } : present(e, x, day);
      return { id, day, counts, total: out.length, names: list.map(v => v.name), rows: rows.map(row => ({ ...tell(row), name: market.byId.get(row[1].id)?.name || row[1].id, reach: row[0] === 'miss' || !far ? null : round(reach(market, { id: row[1].id, t: row[1].t, side: row[1].side }, day, far)) })) };
    },
    // The closest day before or after with something to see: a signal, on this stock or on any.
    next(market, ids, day, { symbol, way = 1 } = {}) {
      let best = null; const limit = datasets.limit(market);
      for (const id of ids) { const e = open(market, id); if (e.st !== 'ready') continue; for (const x of symbol ? e.at.triggers.get(symbol) || [] : e.record.triggers) if (x.day <= limit && (way > 0 ? x.day > day : x.day < day) && (!best || (way > 0 ? x.day < best.day : x.day > best.day))) best = { strategy: id, id: x.id, day: x.day }; }
      return best;
    },
    report(market, id, day, options) {
      const e = need(market, id), book = money(e, options), r = report({ dates: market.dates, record: e.record, book, versions: e.list, rounds: e.runs.map(q => q.rounds), day, priceAt: lastClose(market), r: e.record.trades.some(t => Number.isFinite(t.r)) }), now = e.record.inForce(day), v = e.list[now], standard = { risk: 0.005, weight: e.x.money?.maxWeight ?? 0.2, gross: 1, start: e.x.money?.start ?? 100000 };
      return { id, name: e.x.name, idea: e.x.idea, proxy: !!e.x.proxy, legend: e.x.legend || null, simulated: market.kind === 'demo', dataset: market.name, quality: market.quality || null, symbols: market.symbols.length, version: { ...v, exitName: e.x.exits?.find(q => q.id === v.exit)?.name || null }, spec: { params: e.x.params, goal: e.x.goal }, ownBook: !!e.runs.at(-1).book, stops: e.record.trades.some(t => t.risk > 0), options: { ...standard, start: book.start, ...options }, standard, skill: e.runs[now].skill?.(day) || null, trials: journal.list('version').filter(q => q.dataset === market.id && q.strategy === id).length, sealedFrom: market.sealedFrom || null, sealReached: !!market.sealedFrom && market.dates.at(-1) >= market.sealedFrom, unsealed: datasets.unsealed(market.id), limit: e.lastDay, ...r, names: Object.fromEntries([...new Set(r.list.slice(0, 400).map(t => t.id))].map(q => [q, market.byId.get(q)?.name || q])), total: r.list.length, list: r.list.slice(0, 400) };
    },
    // The whole list, for a file. Very long ones are cut and say so.
    trades(market, id, day, options) { const e = need(market, id), { list } = report({ dates: market.dates, record: e.record, book: money(e, options), versions: e.list, rounds: [], day, priceAt: lastClose(market) }); return { total: list.length, names: Object.fromEntries([...new Set(list.slice(0, 20000).map(t => t.id))].map(q => [q, market.byId.get(q)?.name || q])), rows: list.slice(0, 20000) }; },
    // What else could have happened: the account's own days in another order, drawn in runs of five
    // because bad days cluster. Where a stop sets the size of a trade, also for smaller and larger bets.
    ruin(market, id, day, { fall, days, ...options } = {}) {
      const e = need(market, id), own = !!e.runs.at(-1).book, ahead = Math.round(number(days, 20, 2520, 252)), floor = 1 - number(fall, 0.05, 0.95, 0.5);
      const look = (more, sims) => { const book = money(e, { ...options, ...more }), n = book.days.findLastIndex(d => d <= day) + 1, steps = []; for (let k = 1; k < n; k++) steps.push(book.equity[k] / book.equity[k - 1] - 1); return { n: steps.length, gross: n ? mean(book.gross.slice(0, n)) : 0, ...(steps.length < 60 ? null : ruin(steps, { risk: 1, trades: ahead, sims, floor })) }; };
      const now = look({}, 2000), stops = !own && e.record.trades.some(t => t.risk > 0);
      return { id, day, own, stops, days: ahead, seen: now.n, gross: now.gross, result: now.marks ? { ruin: now.ruin, loss: now.loss, fall: now.fall, final: now.final, marks: now.marks, bands: now.bands, sims: now.sims } : null,
        ladder: stops && now.marks ? [0.0025, 0.005, 0.01, 0.02, 0.04].map(risk => { const q = look({ risk }, 800); return { risk, gross: q.gross, ruin: q.ruin, fall: q.fall[2], final: q.final[2], low: q.final[0] }; }) : null };
    },
    run(market, id) { const x = find(id); if (stateOf(market, x) !== 'ready') throw fail('这个数据集缺少需要的数据', 409); const e = open(market, id, { ask: true }); if (e.st === 'broken') throw fail(e.busy.text, 409); return { ok: true }; },
    save(market, id, given) {
      const x = find(id), own = state.get(key(market, id)) || [], list = versions(market, x), note = String(given.note || '').trim().slice(0, 300), from = given.from ? market.dates[datasets.dayOf(market, given.from)] : null;
      if (stateOf(market, x) !== 'ready') throw fail('这个数据集缺少需要的数据', 409);
      if (!note) throw fail('请写明这一版改了什么、为什么改');
      if (own.length >= 60) throw fail('版本太多了，先删掉不用的');
      const top = Math.max(...list.map(v => Number(/^v(\d+)$/.exec(v.name)?.[1]) || 0)), v = shape(x, { ...given, name: String(given.name || '').trim().slice(0, 24) || 'v' + (top + 1), from, note, at: new Date().toISOString() });
      if (list.some(q => q.name === v.name)) throw fail('已经有同名的版本');
      if (list.some(q => JSON.stringify([q.from, ...core(q)]) === JSON.stringify([v.from, ...core(v)]))) throw fail('和已有的版本完全一样');
      state.set(key(market, id), [...own, v]);
      try { open(market, id, { ask: true }); } catch (error) { state.set(key(market, id), own); throw error; }
      return { ok: true, name: v.name };
    },
    remove(market, id, name) {
      const own = state.get(key(market, id)) || [], v = own.find(q => q.name === name); if (!v) throw fail('内置版本不能删除', 409);
      state.set(key(market, id), own.filter(q => q !== v)); journal.add('version-removed', { dataset: market.id, strategy: id, name, spec: v });
      return { ok: true };
    },
    // The settings in force on a day, for whoever draws with them.
    settingsOn(market, id, day) { const list = versions(market, find(id)); let v = list[0]; for (const q of list) if (q.day <= day) v = q; return v.params; },
    // Everything tried on a data set with this strategy.
    tried: (dataset, id) => new Set(journal.list('version').filter(e => e.dataset === dataset && (!id || e.strategy === id)).map(e => e.run)).size,
    today: (market, id, day) => { const e = open(market, id); return e.st === 'ready' ? new Set(e.record.triggers.filter(x => x.day === day).map(x => x.id)) : new Set(); },
    lastBar: (market, id, day) => barAt(stockOf(market, id), day, 400)
  };
}
