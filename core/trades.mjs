// One entry, several ways out. Every exit rule sees the same fills, costs and initial stop.
//
// Timing: a signal at today's close is filled at the next open. Stops and limits rest in the
// market from the following bar on; when a bar touches both, the stop is assumed to come first.
// Decisions made at a close are executed at the next open.
import { features } from './market.mjs';

export const EXITS = [
  { id: 'atr', name: 'ATR 移动止损', params: { k: 3 }, note: '持有期最高价减 3 倍 ATR，只上移不下移' },
  { id: 'swing', name: '前期摆动低点', params: { w: 5 }, note: '左右各 5 根确认后的局部低点，确认当天才生效' },
  { id: 'partial', name: '分批退出', params: { first: 3, second: 6, k: 3 }, note: '+3R、+6R 各卖三分之一，剩余用 ATR 跟踪' },
  { id: 'fixed', name: '固定止盈', params: { r: 2 }, note: '+2R 全部卖出' },
  { id: 'time', name: '持有 60 天', params: { days: 60 }, note: '只用初始止损，满 60 个交易日卖出' }
];

const RULES = {
  atr: (s, f, p) => ({ high, j }) => ({ stop: high - p.k * f.atr20[j] }),
  swing: (s, f, p) => ({ j, e }) => {
    const m = j - p.w;
    if (m < e) return {};
    for (let k = m - p.w; k <= j; k++) if (k < s.start[j] || s.l[k] < s.l[m]) return {};
    return { stop: s.l[m] };
  },
  partial: (s, f, p) => ({ high, j }) => ({ stop: high - p.k * f.atr20[j] }),
  fixed: () => () => ({}),
  time: (s, f, p) => ({ j, e }) => j - e + 1 >= p.days ? { leave: '持有期满' } : {}
};
const TARGETS = { partial: p => [{ r: p.first, part: 1 / 3 }, { r: p.second, part: 1 / 3 }], fixed: p => [{ r: p.r, part: 1 }] };

// A stop closer than `minRisk` of the price would be noise, and would inflate every R.
export const COSTS = { slip: 0.002, stopAtr: 2, minRisk: 0.04, maxHold: 250 };

// `lastDay` is the seal: nothing after it is read, and positions still open there stay unresolved.
export function openTrade(s, t, { slip = COSTS.slip, stopAtr = COSTS.stopAtr, minRisk = COSTS.minRisk, lastDay = Infinity } = {}) {
  const e = t + 1, f = features(s);
  if (e >= s.c.length || s.start[e] !== s.start[t] || s.day[e] - s.day[t] > 5 || s.day[e] > lastDay) return null;
  const entry = s.o[e] * (1 + slip), risk = Math.min(Math.max(stopAtr * f.atr20[t], minRisk * entry), entry * 0.5);
  return entry > 0 && risk > 0 ? { e, entry, risk, stop: entry - risk } : null;
}

// No bar for ten sessions before the end of the period: delisted, not merely paused.
export const gone = (s, lastDay) => Number.isFinite(lastDay) && s.day[s.c.length - 1] + 10 < lastDay;

export function runTrade(s, t, exit, options = {}) {
  const o = { ...COSTS, lastDay: Infinity, ...options }, open = openTrade(s, t, o);
  if (!open) return { status: 'unfilled', t };
  const spec = EXITS.find(x => x.id === exit), params = { ...spec.params, ...o.params }, f = features(s);
  const { e, entry, risk } = open, step = RULES[exit](s, f, params);
  const targets = (TARGETS[exit]?.(params) || []).map(x => ({ price: entry + x.r * risk, part: x.part }));
  const n = s.c.length, usable = j => j < n && s.start[j] === s.start[e] && s.day[j] <= o.lastDay;
  let stop = open.stop, left = 1, gained = 0, high = entry, low = entry, leave = null, reason = null, j = e;
  const fills = [];
  const sell = (price, part, why) => { const p = price * (1 - o.slip); gained += part * (p - entry); left -= part; fills.push({ day: s.day[j], price: p, part }); reason = why; };
  for (; ; j++) {
    if (!usable(j)) { j--; break; }
    if (leave) { sell(s.o[j], left, leave); break; }
    if (j > e && s.o[j] <= stop) { sell(s.o[j], left, stop > open.stop ? '跟踪止损' : '初始止损'); low = Math.min(low, s.o[j]); break; }
    if (s.l[j] <= stop) { sell(stop, left, stop > open.stop ? '跟踪止损' : '初始止损'); low = Math.min(low, stop); high = Math.max(high, s.o[j]); break; }
    while (targets.length && s.h[j] >= targets[0].price) { const x = targets.shift(); sell(Math.max(x.price, j > e ? s.o[j] : 0), Math.min(left, x.part), '到达目标价'); if (left < 1e-9) break; }
    high = Math.max(high, s.h[j]); low = Math.min(low, s.l[j]);
    if (left < 1e-9) { left = 0; break; }
    const next = step({ j, e, high, entry, risk });
    if (next.stop > stop) stop = Math.min(next.stop, s.c[j]);
    leave = next.leave || (j - e + 1 >= o.maxHold ? '超过最长持有' : null);
  }
  // The stock stopped trading for good: settle at its last price. Leaving the position "open"
  // would drop exactly the worst losers from every average.
  if (left > 1e-9 && j === n - 1 && gone(s, o.lastDay)) sell(s.c[j], left, '停止交易，按最后价结算');
  const closed = left < 1e-9 || left === 0, last = Math.max(e, Math.min(j, n - 1));
  const marked = closed ? gained : gained + left * (s.c[last] - entry);
  return {
    status: closed ? 'closed' : 'open', t, id: s.id, side: 1, signalDay: s.day[t], entryDay: s.day[e], exitDay: s.day[last], entry, risk,
    r: marked / risk, gain: marked / entry, hold: s.day[last] - s.day[e] + 1, reason: closed ? reason : '到期未平仓', fills,
    up: high / entry - 1, dip: low / entry - 1
  };
}
