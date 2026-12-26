// The blind test. A strategy only ever sees the past; what really happened is judged later, on the
// day it became known. Four things can be said about it afterwards:
//   hit    it triggered, and the move came
//   false  it triggered, and nothing came
//   miss   the move came without any trigger
//   wait   it triggered, and the answer is still open
// Everything carries the day it became known, so a replay can be cut at any date without
// computing it again and without showing anything early.
import { findSignals, FAMILIES } from './signals.mjs';
import { tradable } from './market.mjs';
import { COSTS } from './trades.mjs';

export const GOAL = { days: 40, times: 1.2 };
// What training should care about more: fewer false alarms, fewer misses, or both alike.
export const AIMS = { strict: 0.5, even: 1, wide: 2 };
export const NEAR = 5;           // bars around the low that still count as "there in time"
const COOL = 20;                 // bars before the same stock may trigger again

const OPEN = { hit: null, known: Infinity };
// Did the price reach the goal within the window, counted from the first price that could be paid?
export function outcome(s, t, { days, times }, { slip = COSTS.slip, lastDay = Infinity } = {}) {
  const e = t + 1, n = s.c.length;
  if (e >= n || s.start[e] !== s.start[t] || s.day[e] - s.day[t] > 5 || s.day[e] > lastDay) return OPEN;
  const price = s.o[e] * (1 + slip) * times, end = s.day[e] + days - 1; let k = e;
  for (; k < n && s.start[k] === s.start[e] && s.day[k] <= Math.min(end, lastDay); k++) if (s.h[k] >= price) return { hit: true, known: s.day[k] };
  if (k < n && s.start[k] !== s.start[e]) return OPEN;              // a break in the data answers nothing
  return end <= lastDay ? { hit: false, known: end } : OPEN;
}

// Moves that really happened: the high reached `times` the lowest close of the last `days` sessions.
// `start` is that low, `known` the day the goal was reached. The next move starts after it.
export function rises(s, { days, times }, { lastDay = Infinity, slip = COSTS.slip } = {}) {
  const out = [], { c, h, day, start } = s, q = new Int32Array(c.length); let head = 0, tail = 0;
  for (let k = 0; k < c.length && day[k] <= lastDay; k++) {
    if (k && start[k] !== start[k - 1]) head = tail = 0;
    while (tail > head && day[k] - day[q[head]] > days) head++;
    const a = q[head];
    if (tail > head && h[k] >= c[a] * (1 + slip) * times) {
      if (tradable(s, a)) out.push({ id: s.id, t: a, day: day[a], end: k, known: day[k], side: 1 });
      head = tail = 0;
    }
    while (tail > head && c[q[tail - 1]] >= c[k]) tail--;
    q[tail++] = k;
  }
  return out;
}

const byStock = rows => { const m = new Map(); for (const x of rows) { const list = m.get(x.id); if (list) list.push(x); else m.set(x.id, [x]); } return m; };
// A move counts as seen when a trigger in its direction came near its start or before its end, or was
// still open (or its position still held, `until`) when it began. Whether that trigger reached its own
// goal is a separate question. `near` is how many bars early still counts.
export const seen = (move, triggers, near = NEAR) => !!triggers?.some(x => x.t < move.end && (x.side || 1) === (move.side || 1) && (x.t >= move.t - near || x.known >= move.day || x.until >= move.day));
export function mark(moves, triggers, near) { const own = byStock(triggers); for (const m of moves) m.caught = seen(m, own.get(m.id), near); return moves; }
const close = (list, t, gap = NEAR) => !!list?.some(x => Math.abs(x.t - t) <= gap);

function cool(rows) {
  const last = new Map(), out = [];
  for (const x of rows) { const before = last.get(x.s.id); if (before !== undefined && x.t - before < COOL) continue; last.set(x.s.id, x.t); out.push(x); }
  return out;
}

// The neighbourhood of a parameter set: what a round of training may choose from.
export function choices(params, base) {
  const list = params.filter(p => !p.options).slice(0, 3), reach = list.length > 1 ? 1 : 2;
  const line = p => { const step = Math.max(p.step, Math.round((p.max - p.min) / 10 / p.step) * p.step), out = new Set(); for (let k = -reach; k <= reach; k++) out.add(Number(Math.max(p.min, Math.min(p.max, base[p.id] + k * step)).toFixed(6))); return [...out]; };
  return list.reduce((sets, p) => sets.flatMap(set => line(p).map(v => ({ ...set, [p.id]: v }))), [{ ...base }]);
}

const upTo = (days, d) => { let lo = 0, hi = days.length; while (lo < hi) { const mid = lo + hi >> 1; if (days[mid] <= d) lo = mid + 1; else hi = mid; } return lo; };
const sorted = list => Float64Array.from(list).sort();
// Hit rate and coverage in one number. Small samples are held back by the constant.
export const score = (hit, wrong, caught, moves, lean = 1) => { const p = hit / (hit + wrong + 3), r = caught / (moves + 3), k = lean * lean; return p + r > 0 ? (1 + k) * p * r / (k * p + r) : 0; };

// Rolling training. Every `every` sessions the settings are chosen again, using nothing but answers
// that were already in on that day; they apply from the next day on. Past triggers stay as they were.
export function train(market, id, { params, goal, every, aim }, { lastDay = market.dates.length - 1, warm = 250 } = {}) {
  const family = FAMILIES.find(f => f.id === id), sets = choices(family.params, params), known = new Map();
  const answer = x => { const key = x.s.id + ':' + x.t; if (!known.has(key)) known.set(key, outcome(x.s, x.t, goal, { lastDay })); return known.get(key); };
  const raw = sets.map(p => findSignals(market, id, p, { toDay: lastDay, cooldown: 1 }).map(x => ({ ...x, id: x.s.id })));
  const moves = market.symbols.flatMap(s => rises(s, goal, { lastDay })), ends = sorted(moves.map(m => m.known));
  const book = raw.map(rows => {
    const own = cool(rows).map(x => ({ id: x.id, t: x.t, day: x.day, ...answer(x) })), at = byStock(own);
    return { hit: sorted(own.filter(x => x.hit === true).map(x => x.known)), wrong: sorted(own.filter(x => x.hit === false).map(x => x.known)), caught: sorted(moves.filter(m => seen(m, at.get(m.id))).map(m => m.known)) };
  });
  const same = sets.findIndex(p => Object.keys(p).every(k => p[k] === params[k]));
  const rounds = [{ n: 1, day: 0, set: same, params: sets[same], first: true }], checks = [];
  let now = same;
  for (let d = Math.min(lastDay, warm + goal.days); d <= lastDay; d += every) {
    const rate = i => { const b = book[i], hit = upTo(b.hit, d), wrong = upTo(b.wrong, d), caught = upTo(b.caught, d), all = upTo(ends, d); return { hit, wrong, caught, moves: all, score: score(hit, wrong, caught, all, AIMS[aim]) }; };
    const table = sets.map((_, i) => rate(i)), here = table[now];
    let best = now; table.forEach((r, i) => { if (r.hit + r.wrong >= 8 && r.score > table[best].score) best = i; });
    checks.push({ day: d, ...table[best], changed: best !== now && table[best].score > here.score * 1.03 });
    if (checks.at(-1).changed) { now = best; rounds.push({ n: rounds.length + 1, day: d + 1, set: best, params: sets[best], ...table[best], before: here.score }); }
  }
  const merged = rounds.flatMap((r, i) => raw[r.set].filter(x => x.day >= r.day && x.day < (rounds[i + 1]?.day ?? Infinity)).map(x => ({ ...x, rev: r.n }))).sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : 1));
  const index = raw.map(byStock);
  return { rounds, checks, sets: sets.length, moves, signals: cool(merged), answer, still: (round, x) => close(index[rounds[round - 1].set].get(x.id), x.t) };
}

// One version of a rule strategy over all of history: triggers with their answers, and all real moves.
export function play(market, id, version, { lastDay = market.dates.length - 1 } = {}) {
  const goal = { ...GOAL, ...version.goal }, options = { lastDay }, rolled = version.every ? train(market, id, { ...version, goal }, options) : null;
  const signals = rolled?.signals || findSignals(market, id, version.params, { toDay: lastDay }).map(x => ({ ...x, id: x.s.id, rev: 1 }));
  const triggers = signals.map(x => ({ id: x.id, t: x.t, day: x.day, side: 1, rev: x.rev, ...(rolled ? rolled.answer(x) : outcome(x.s, x.t, goal, options)) }));
  const moves = rolled?.moves || market.symbols.flatMap(s => rises(s, goal, options));
  return { signals, triggers, moves: mark(moves, triggers), rounds: rolled?.rounds || [{ n: 1, day: 0, params: version.params, first: true }], checks: rolled?.checks || [], sets: rolled?.sets || 1, still: rolled?.still };
}

// Several versions, each in force from its own day on, become one record. Conclusions of the past
// stay with the version that made them. `runs` belongs to `versions`, oldest first.
export function compose(versions, runs, { near = NEAR } = {}) {
  const from = versions.map(v => v.day ?? 0), inForce = d => { let k = 0; versions.forEach((_, i) => { if (from[i] <= d) k = i; }); return k; };
  const own = runs.map(r => byStock(r.triggers)), last = versions.length - 1;
  const triggers = runs.flatMap((r, i) => r.triggers.filter(x => inForce(x.day) === i).map(x => ({ ...x, v: i }))).sort((a, b) => a.day - b.day || (a.id < b.id ? -1 : 1));
  // Alarms an older version would have raised here for nothing, and the one in force does not.
  const old = runs.flatMap((r, i) => i === last ? [] : r.triggers.filter(x => x.hit === false && x.day >= from[i] && inForce(x.day) !== i && !close(own[inForce(x.day)].get(x.id), x.t, near)).map(x => ({ ...x, v: i, by: inForce(x.day) })));
  const moves = mark(runs[last].moves.map(m => ({ ...m })), triggers, near);
  return {
    triggers, moves, old, inForce,
    trades: runs.flatMap((r, i) => (r.trades || []).filter(x => inForce(x.signal) === i).map(x => ({ ...x, v: i }))).sort((a, b) => a.entryDay - b.entryDay || (a.id < b.id ? -1 : 1)),
    // Has the false alarm been cured by what is in force on day `d`?
    cured(x, d) {
      const w = inForce(d);
      if (w !== x.v) return !close(own[w].get(x.id), x.t, near);
      const { rounds, still } = runs[x.v], round = rounds.filter(r => r.day <= d).at(-1).n;
      return round === x.rev || !still ? null : !still(round, x);
    }
  };
}

// The record as it stood after day `d`.
export function tally({ triggers, moves, old }, d, only) {
  const mine = only ? x => x.id === only && x.day <= d : x => x.day <= d, out = { n: 0, hit: 0, wrong: 0, wait: 0, miss: 0, caught: 0, old: 0 };
  for (const x of triggers) if (mine(x)) { out.n++; if (x.known > d || x.hit === null) out.wait++; else if (x.hit) out.hit++; else out.wrong++; }
  for (const m of moves) if (mine(m) && m.known <= d) { if (m.caught) out.caught++; else out.miss++; }
  for (const x of old) if (mine(x) && x.known <= d) out.old++;
  return { ...out, precision: out.hit + out.wrong ? out.hit / (out.hit + out.wrong) : null, recall: out.caught + out.miss ? out.caught / (out.caught + out.miss) : null };
}
