// Indicators and strategies written in the studio. Each is one plain file in data/scripts, so it stays on this
// computer and can be copied, kept or edited elsewhere. An indicator
// draws on the chart; a strategy does that too and makes the record that replay and report are built on.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import { barAt, tradable } from '../core/market.mjs';
import { COSTS, gone } from '../core/trades.mjs';
import { rises } from '../core/blind.mjs';
import { fail } from './research.mjs';

const KIT = readFileSync(new URL('./script-kit.js', import.meta.url), 'utf8'), ID = /^U\d{2,4}$/, MAX = 400000, stamp = date => Date.parse(date + 'T00:00:00Z') / 1000;
const sign = code => createHash('sha256').update(KIT + '\n' + code).digest('hex').slice(0, 12);
export const PATIENCE = { silent: 6000 };

// ---------- the other side of the fence ----------
// The caller waits here for the answer. Only silence is limited, not the total: a long market is
// fine as long as one stock after the other gets done.
let unit = null;
function thread() {
  if (unit) return unit;
  const { port1, port2 } = new MessageChannel(), signal = new SharedArrayBuffer(8), worker = new Worker(new URL('./script-worker.mjs', import.meta.url), { workerData: { port: port2, signal, kit: KIT }, transferList: [port2], resourceLimits: { maxOldGenerationSizeMb: 768 } }), mine = unit = { worker, port: port1, flag: new Int32Array(signal) };
  const over = () => { if (unit === mine) unit = null; }; worker.on('error', over); worker.on('exit', over); worker.unref();
  return mine;
}
function ask(code, id, jobs, options) {
  const { worker, port, flag } = thread(), before = Atomics.load(flag, 0), file = id + '.js'; port.postMessage({ code, file, jobs, options }, jobs.flatMap(j => ['open', 'high', 'low', 'close', 'volume', 'time'].map(k => j[k].buffer)));
  for (let done = -1; Atomics.wait(flag, 0, before, PATIENCE.silent) === 'timed-out';) { const now = Atomics.load(flag, 1); if (now !== done) { done = now; continue; } unit = null; port.close(); void worker.terminate(); return { results: [], error: { message: '一直没有算完。看看有没有停不下来的循环，或者存了太多东西', line: null }, job: null }; }
  return receiveMessageOnPort(port).message;
}

const PLAIN = [
  [/^(\S+) is not defined$/, (_, x) => `没有 ${x} 这个名字，检查拼写，或者先定义它`], [/^Assignment to constant variable\.$/, () => 'const 定义的不能再改，要改的用 let'], [/^Unexpected end of input$/, () => '代码没有写完，少了 } 或者 )'], [/^missing \) after argument list$/, () => '括号没有写完，少了 ) 或者逗号'],
  [/^Unexpected token '?(.+?)'?$/, (_, x) => `这里多了或者放错了 ${x}`], [/^Unexpected identifier '?(.+?)'?$/, (_, x) => `${x} 前面少了符号，例如逗号或分号`], [/^Invalid or unexpected token$/, () => '有认不出的字符，常见的是中文标点或者引号没有配对'], [/^(.+) is not a function$/, (_, x) => `${x} 不是函数`], [/^Identifier '(.+)' has already been declared$/, (_, x) => `${x} 定义了两次`],
  [/^Cannot read propert.* of (undefined|null) \(reading '(.+)'\)$/, (_, x, y) => `想读 ${y}，但它前面的东西是空的`], [/^Cannot assign to read only property '(.+)'/, (_, x) => `${x} 是软件给的，不能改，换一个名字`]
];
const said = ({ message, line }) => { let text = message; for (const [re, f] of PLAIN) { const m = re.exec(message); if (m) { text = f(...m); break; } } return (line ? `第 ${line} 行：` : '') + text; };

// ---------- bars ----------
// No volume at all is something else than a volume of zero.
const volumes = v => v.some(x => x > 0) ? v : v.fill(NaN);
const job = (bars, open_end = false) => { const pick = k => Float64Array.from(bars, b => b[k]); return { open: pick('open'), high: pick('high'), low: pick('low'), close: pick('close'), volume: volumes(pick('volume')), time: pick('time'), open_end }; };
// Something to try new code on: made up, and always the same.
const SAMPLE = (() => { let x = 7, p = 40; const r = () => (x = x * 16807 % 2147483647) / 2147483647; return Array.from({ length: 700 }, (_, i) => { const open = p; p = Math.max(5, p * (1 + (r() - 0.49) * 0.05)); return { time: 1.6e9 + i * 86400, open, close: p, high: Math.max(open, p) * (1 + r() * 0.012), low: Math.min(open, p) * (1 - r() * 0.012), volume: Math.round(1e6 * (0.4 + r() * 1.6)) }; }); })();

// ---------- from orders to a record ----------
// Every signal is followed on its own to its end: stop, target, a signal the other way, or `flat`.
// It was right if that made money after costs. A bar that touches both counts as stopped.
export function follow(s, end, orders, lastDay, slip = COSTS.slip) {
  const out = [], usable = j => j < end && s.day[j] <= lastDay;
  orders.forEach((q, k) => {
    if (!q.side) return; const { t, side } = q, e = t + 1, x = { t, side, day: s.day[t], tag: q.text }; out.push(x);
    if (!usable(e) || s.day[e] - s.day[t] > 5) return; const raw = s.o[e], better = (a, b) => (a - b) * side > 0;
    if (q.stop !== undefined && !better(raw, q.stop)) { Object.assign(x, { hit: false, known: s.day[e], note: '第二天开盘已经越过止损，没有进场' }); return; }
    const target = q.target ?? (q.rr ? raw + q.rr * (raw - q.stop) : undefined), entry = raw * (1 + side * slip), leave = (j, price, reason, atOpen = false) => Object.assign(x, { out: j, atOpen, exitDay: s.day[j], exit: price * (1 - side * slip), reason });
    Object.assign(x, { e, entryDay: s.day[e], entry, stop: q.stop, target, risk: q.stop === undefined ? undefined : Math.abs(entry - q.stop) });
    let next = k + 1, why = null, j = e;
    for (; usable(j); j++) {
      if (why) { leave(j, s.o[j], why, true); break; }
      if (q.stop !== undefined && j > e && !better(s.o[j], q.stop)) { leave(j, s.o[j], '止损', true); break; }
      if (q.stop !== undefined && !better(side > 0 ? s.l[j] : s.h[j], q.stop)) { leave(j, q.stop, '止损'); break; }
      if (target !== undefined && !better(target, side > 0 ? s.h[j] : s.l[j])) { leave(j, better(s.o[j], target) ? s.o[j] : target, '止盈'); break; }
      while (next < orders.length && orders[next].t <= j) { const o = orders[next++]; if (o.side !== side) why = o.side ? '反向信号' : o.text || '离场信号'; }
    }
    if (x.exit === undefined && (end < s.c.length && s.day[end] <= lastDay || end === s.c.length && gone(s, lastDay))) leave(end - 1, s.c[end - 1], end < s.c.length ? '行情在这里断开，按最后价结算' : '停止交易，按最后价结算');
    if (x.exit !== undefined) { x.gain = side * (x.exit / entry - 1); if (x.risk > 0) x.r = side * (x.exit - entry) / x.risk; x.hit = x.gain > 0; x.known = x.exitDay; }
  });
  return out;
}
// One position per stock: a signal in the same direction adds nothing, one the other way turns it round.
export function hold(id, rows) {
  const out = []; let till = -1, free = false;
  for (const x of rows) { if (x.e === undefined || x.e < till || x.e === till && !free) continue; till = x.out ?? Infinity; free = !!x.atOpen; out.push({ id, side: x.side, signal: x.day, entryDay: x.entryDay, entry: x.entry, stop: x.stop, target: x.target, risk: x.risk, r: x.r, tag: x.tag, ...(x.exit !== undefined && { exitDay: x.exitDay, exit: x.exit, reason: x.reason }) }); }
  return out;
}
// Falls that really happened, the mirror image of `rises`: the low came down to 1/times of the highest close.
export function falls(s, { days, times }, { lastDay = Infinity, slip = COSTS.slip } = {}) {
  const out = [], { c, l, day, start } = s, q = new Int32Array(c.length); let head = 0, tail = 0;
  for (let k = 0; k < c.length && day[k] <= lastDay; k++) {
    if (k && start[k] !== start[k - 1]) head = tail = 0; while (tail > head && day[k] - day[q[head]] > days) head++;
    const a = q[head]; if (tail > head && l[k] * times <= c[a] * (1 - slip)) { if (tradable(s, a)) out.push({ id: s.id, t: a, day: day[a], end: k, known: day[k], side: -1 }); head = tail = 0; }
    while (tail > head && c[q[tail - 1]] <= c[k]) tail--; q[tail++] = k;
  }
  return out;
}

export function createScripts(dir) {
  const old = join(dir, 'history'), path = id => join(dir, id + '.js'), known = new Map(), names = () => existsSync(dir) ? readdirSync(dir).filter(f => ID.test(f.slice(0, -3)) && f.endsWith('.js')).map(f => f.slice(0, -3)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)) : [];
  const need = id => { if (!ID.test(id || '') || !existsSync(path(id))) throw fail('没有这段代码', 404); return path(id); }, read = id => readFileSync(need(id), 'utf8').replaceAll('\r\n', '\n').replace(/^\ufeff/, '');
  // Runs new code once on the sample to learn its name and settings, or what is wrong with it.
  function about(id) {
    const code = read(id), print = sign(code), had = known.get(id); if (had?.print === print) return had;
    const { results, error } = ask(code, id, [job(SAMPLE)], { about: true }), info = error ? null : JSON.parse(results[0]), problem = error ? said(error) : info.kind ? null : "第一行要写 indicator('名称') 或者 strategy('名称')";
    const x = { id, print, code, problem, line: error?.line ?? null, ...(info || { params: [], switches: [], name: '', idea: '' }) }; x.kind ||= /^\s*indicator\s*\(/m.test(code) ? 'indicator' : 'strategy'; x.name ||= /(?:strategy|indicator)\(\s*(['"`])(.+?)\1/.exec(code)?.[2]?.slice(0, 40) || '没有名称'; x.engine = engine(x); known.set(id, x); return x;
  }
  function engine(x) {
    const { id, code, misses = { days: 60, times: 1.5 } } = x;
    return {
      id, name: x.name, idea: x.idea || '', needs: 'K', script: true, code: x.print, problem: x.problem, switches: x.switches, params: x.params, money: x.money, cycles: [0], versions: [{ name: 'v1', note: '代码里写的默认值' }],
      goal: [{ id: 'days', name: '多少天内', note: '只用来数漏报', value: misses.days, min: 2, max: 250, step: 1, unit: '个交易日' }, { id: 'times', name: '走出多大的行情', note: '涨到几倍，或者跌到几分之一', value: misses.times, min: 1.02, max: 10, step: 0.01, unit: '倍' }],
      legend: { goal: '按计划出场时是赚的：止损、止盈，或者反向信号', miss: '{days} 个交易日内走出 {times} 倍的行情', own: true },
      available: () => x.problem ? 'broken' : 'ready',
      run({ market, version, toDay }) {
        const jobs = [], from = [];
        for (const s of market.symbols) {
          let n = s.day.length; while (n && s.day[n - 1] > toDay) n--;
          for (let a = 0, b; a < n; a = b) { b = a + 1; while (b < n && s.start[b] === s.start[a]) b++; if (b - a < 2) continue; const cut = k => Float64Array.from(s[k].subarray ? s[k].subarray(a, b) : s[k].slice(a, b)); jobs.push({ open: cut('o'), high: cut('h'), low: cut('l'), close: cut('c'), volume: volumes(cut('v')), time: Float64Array.from({ length: b - a }, (_, i) => stamp(market.dates[s.day[a + i]])), open_end: false }); from.push({ s, a, b }); }
        }
        const { results, error, job: k } = jobs.length ? ask(code, id, jobs, { params: version.params }) : { results: [] }; if (error) throw fail(said(error) + (from[k] ? `（${from[k].s.id}）` : ''));
        const triggers = [], trades = [], sides = new Set([1]);
        results.forEach((text, i) => {
          const { s, a, b } = from[i], orders = JSON.parse(text).orders.map(o => ({ ...o, t: a + o.i })).sort((p, q) => p.t - q.t), rows = follow(s, b, orders, toDay);
          for (const x of rows) { sides.add(x.side); triggers.push({ id: s.id, t: x.t, day: x.day, side: x.side, hit: x.hit ?? null, known: x.known ?? Infinity, until: x.entryDay === undefined ? undefined : x.exitDay ?? Infinity, tag: x.tag, note: x.note }); } trades.push(...hold(s.id, rows));
        });
        return { triggers, trades, moves: market.symbols.flatMap(s => [...rises(s, version.goal, { lastDay: toDay }), ...(sides.has(-1) ? falls(s, version.goal, { lastDay: toDay }) : [])]) };
      }
    };
  }
  const keep = (id, code, at) => { const folder = join(old, id); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, new Date(at).toISOString().replaceAll(':', '').slice(0, 17) + '-' + sign(code).slice(0, 6) + '.js'), code); };
  const past = id => { const folder = join(old, ID.test(id || '') ? id : 'none'); return existsSync(folder) ? readdirSync(folder).filter(f => f.endsWith('.js')).sort().reverse() : []; };

  return {
    engines: () => names().map(about).filter(x => x.kind === 'strategy').map(x => x.engine),
    list: () => names().map(about).map(({ id, kind, name, idea, problem, line, params, switches }) => ({ id, kind, name, idea: idea || '', problem, line, params, switches })),
    kind: id => { need(id); return about(id).kind; },
    get(id) { const x = about(id); return { id, kind: x.kind, name: x.name, code: x.code, problem: x.problem, line: x.line, at: statSync(path(id)).mtimeMs, old: past(id).map(file => ({ file, at: Date.parse(`${file.slice(0, 13)}:${file.slice(13, 15)}:${file.slice(15, 17)}Z`) })) }; },
    was(id, file) { if (!past(id).includes(file)) throw fail('没有这个旧版本', 404); return { code: readFileSync(join(old, id, file), 'utf8') }; },
    // Code with a mistake in it is kept too, so that nothing typed gets lost; it just does not run.
    save({ id, code }) {
      code = String(code ?? '').replaceAll('\r\n', '\n'); if (!code.trim()) throw fail('代码是空的'); if (code.length > MAX) throw fail('代码太长了', 413);
      if (id) { const before = read(id); if (before !== code) keep(id, before, statSync(path(id)).mtimeMs); }
      else { const used = [...names(), ...(existsSync(old) ? readdirSync(old) : [])].map(x => Number(/^U(\d+)$/.exec(x)?.[1]) || 0), next = Math.max(0, ...used) + 1; if (next > 9999) throw fail('策略太多了'); id = 'U' + String(next).padStart(2, '0'); }
      mkdirSync(dir, { recursive: true }); writeFileSync(path(id) + '.tmp', code); renameSync(path(id) + '.tmp', path(id)); return this.get(id);
    },
    // Taken off the list, but its last text stays with the earlier ones. The number is not used again.
    remove(id) { const code = read(id); keep(id, code, Date.now()); renameSync(path(id), join(old, id, 'last.txt')); known.delete(id); return { ok: true }; },
    // What the code draws on one set of bars.
    draw(id, bars, { params, switches } = {}) {
      const x = about(id); if (x.problem) return { problem: x.problem, line: x.line }; if (bars.length < 2) return { times: [], plots: [] };
      const { results, error } = ask(x.code, id, [job(bars, !bars.at(-1).closed)], { draw: true, params, switches }); if (error) return { problem: said(error), line: error.line };
      const { orders, params: _, switches: all, misses, money, idea, kind, name, ...rest } = JSON.parse(results[0]); return { name, signals: orders.filter(o => o.side).length, kind: x.kind, times: bars.map(b => b.time), ...rest };
    },
    close() { const now = unit; unit = null; if (now) { now.port.close(); return now.worker.terminate(); } }
  };
}
