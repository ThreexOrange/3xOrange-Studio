// A market is a shared calendar plus one compact series per stock.
//   market = { id, name, kind, dates: ['YYYY-MM-DD'], symbols: [series], sealedFrom, notes }
//   series = { id, name, sector, day[], seg[], o[], h[], l[], c[], v[], extra... }
// `day` maps each bar to the calendar; a halted stock simply has no bar that day.
import { rollMean, rollStd, priorExtreme, trueRange, returns, change } from './math.mjs';

export function prepare(market) {
  market.byId = new Map(market.symbols.map(s => [s.id, s]));
  for (const s of market.symbols) {
    const n = s.c.length;
    s.start = new Int32Array(n);
    for (let t = 1; t < n; t++) s.start[t] = s.seg && s.seg[t] !== s.seg[t - 1] ? t : s.start[t - 1];
    s.at = new Int32Array(market.dates.length).fill(-1);
    for (let t = 0; t < n; t++) s.at[s.day[t]] = t;
  }
  market.dateIndex = new Map(market.dates.map((d, i) => [d, i]));
  return market;
}

// Last bar at or before a calendar day, or -1 when the stock had stopped trading for over `stale` days.
export function barAt(s, day, stale = 5) {
  for (let d = day; d >= 0 && d >= day - stale; d--) if (s.at[d] >= 0) return s.at[d];
  return -1;
}

const lazy = new WeakMap();
// Features are computed once per series on first use.
export function features(s) {
  if (lazy.has(s)) return lazy.get(s);
  const { h, l, c, v, start } = s, cache = {};
  const define = (key, make) => Object.defineProperty(cache, key, { configurable: true, enumerable: true, get() { const value = make(); Object.defineProperty(cache, key, { value }); return value; } });
  define('ret', () => returns(c, start));
  define('dv', () => Float64Array.from(c, (x, t) => v[t] * (h[t] + l[t] + x) / 3));
  define('tr', () => trueRange(h, l, c, start));
  define('atr20', () => rollMean(cache.tr, 20, start));
  define('sma20', () => rollMean(c, 20, start));
  define('sma50', () => rollMean(c, 50, start));
  define('sd10', () => rollStd(cache.ret, 10, start));
  define('sd60', () => rollStd(cache.ret, 60, start));
  define('volRatio', () => cache.sd10.map((x, t) => x / cache.sd60[t]));
  define('dv5', () => rollMean(cache.dv, 5, start));
  define('dv20', () => rollMean(cache.dv, 20, start));
  define('dv60', () => rollMean(cache.dv, 60, start));
  // Relative volume compares today with the 60 sessions before it.
  define('rv', () => cache.dv.map((x, t) => t > start[t] ? x / cache.dv60[t - 1] : NaN));
  define('rv5', () => cache.dv5.map((x, t) => t - 5 >= start[t] ? x / cache.dv60[t - 5] : NaN));
  define('hi20', () => priorExtreme(h, 20, start));
  define('hi60', () => priorExtreme(h, 60, start));
  define('lo20', () => priorExtreme(l, 20, start, -1));
  define('ret10', () => change(c, 10, start));
  define('ret20', () => change(c, 20, start));
  define('ret5', () => change(c, 5, start));
  lazy.set(s, cache);
  return cache;
}

// Equal-weight index of everything that traded on both days. Cached on the market.
export function marketIndex(market) {
  if (market.index) return market.index;
  const T = market.dates.length, sum = new Float64Array(T), count = new Int32Array(T);
  for (const s of market.symbols) {
    const { ret } = features(s);
    for (let t = 1; t < s.c.length; t++) if (Number.isFinite(ret[t]) && s.day[t] - s.day[t - 1] <= 5) { sum[s.day[t]] += Math.max(-0.5, Math.min(0.5, ret[t])); count[s.day[t]]++; }
  }
  const level = new Float64Array(T), start = new Int32Array(T); level[0] = 100;
  for (let d = 1; d < T; d++) level[d] = level[d - 1] * (1 + (count[d] ? sum[d] / count[d] : 0));
  return market.index = { level, count, ret20: change(level, 20, start), sma60: rollMean(level, 60, start), ret10: change(level, 10, start), ret5: change(level, 5, start) };
}

export const tradable = (s, t, { price = 1, dollars = 5e5, history = 120 } = {}) =>
  t >= 0 && t - s.start[t] >= history && s.c[t] >= price && features(s).dv20[t] >= dollars;
