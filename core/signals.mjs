// Strategies as testable hypotheses. The three here are textbook examples that show how the pieces
// fit together; your own are written in the studio or added by a pack through `addFamily`.
// Each one states the data it needs; without that data it reports "missing" instead of
// falling back to something similar.
import { features, marketIndex, tradable } from './market.mjs';
import { rng } from './math.mjs';

export const FAMILIES = [
  { id: 'E01', name: '均线金叉', needs: 'K', idea: '示例：20 日均线上穿 50 日均线，并且当天有量', params: [
    { id: 'volume', name: '当日量能', value: 1, min: 0.5, max: 4, step: 0.25, unit: '倍以上' }, { id: 'above', name: '收盘高出 50 日线', value: 0, min: 0, max: 10, step: 1, unit: '% 以上' }] },
  { id: 'E02', name: '通道突破', needs: 'K', idea: '示例：收盘突破前 20 日最高价，并且当天放量', params: [
    { id: 'volume', name: '突破日量能', value: 1.5, min: 0.5, max: 5, step: 0.25, unit: '倍以上' }, { id: 'beyond', name: '高出通道上沿', value: 1, min: 0, max: 10, step: 0.5, unit: '% 以上' }] },
  { id: 'E03', name: '超跌反弹', needs: 'K', idea: '示例：5 天里跌了很多，当天收阳', params: [
    { id: 'drop', name: '5 日跌幅', value: 10, min: 3, max: 40, step: 1, unit: '% 以上' }, { id: 'back', name: '当日涨幅', value: 1, min: 0, max: 10, step: 0.5, unit: '% 以上' }] }
];
const byId = new Map(FAMILIES.map(f => [f.id, f]));

// What a stock must carry before a strategy can be asked about it, by data code.
const COVERS = { K: () => true, W: s => !!s.sector };
const covered = (family, s) => !!COVERS[family.needs]?.(s);

export const availability = (market, id) => market.symbols.some(s => covered(byId.get(id), s)) ? 'ready' : 'missing';

export function settings(id, given = {}) {
  return Object.fromEntries((byId.get(id)?.params || []).map(p => {
    const v = Number(given[p.id]);
    return [p.id, given[p.id] !== undefined && Number.isFinite(v) ? Math.max(p.min, Math.min(p.max, v)) : p.value];
  }));
}

const TESTS = {
  E01(market, s, p) {
    const f = features(s);
    return t => f.sma20[t - 1] <= f.sma50[t - 1] && f.sma20[t] > f.sma50[t] && f.rv[t] >= p.volume && s.c[t] >= f.sma50[t] * (1 + p.above / 100);
  },
  // The channel is measured before today, so a breakout cannot confirm itself.
  E02(market, s, p) {
    const f = features(s);
    return t => s.c[t] > f.hi20[t] * (1 + p.beyond / 100) && f.rv[t] >= p.volume;
  },
  E03(market, s, p) {
    const f = features(s);
    return t => f.ret5[t - 1] <= -p.drop / 100 && s.c[t] > s.o[t] && f.ret[t] >= p.back / 100;
  }
};

// A strategy from outside joins the list. It is handed one stock, that stock's features and the
// market index, and nothing else: that is what lets `looksAhead` check it.
export function addFamily({ id, name, idea = '', needs = 'K', proxy = false, params = [], test, pack, code }) {
  const no = why => { throw new Error(`策略 ${id || ''}：${why}`); };
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(id || '')) no('编号要写成 P01 这样，大写字母开头');
  if (byId.has(id)) no('这个编号已经有了');
  if (!name || typeof test !== 'function') no('需要 name 和 test');
  if (!COVERS[needs]) no(`needs 只能是 ${Object.keys(COVERS).join('、')}`);
  for (const p of params) if (!/^\w{1,20}$/.test(p.id || '') || ![p.value, p.min, p.max, p.step].every(Number.isFinite) || p.value < p.min || p.value > p.max || !(p.step > 0)) no(`参数 ${p.id || ''} 需要 value、min、max、step`);
  const family = { id, name: String(name), idea, needs, proxy, params: params.map(p => ({ name: p.id, unit: '', ...p })), pack, code, test };
  FAMILIES.push(family); byId.set(id, family);
  TESTS[id] = (market, s, p) => test({ s, f: features(s), index: marketIndex(market), params: p });
}

// Every signal is dated at the close it became visible; the earliest fill is the next open.
export function findSignals(market, id, given, { fromDay = 0, toDay = market.dates.length - 1, cooldown = 20 } = {}) {
  if (availability(market, id) !== 'ready') return [];
  const family = byId.get(id), params = settings(id, given), out = [];
  for (const s of market.symbols) {
    if (!covered(family, s)) continue;
    const hit = TESTS[id](market, s, params);
    let last = -Infinity;
    for (let t = 120; t < s.c.length; t++) {
      if (s.day[t] < fromDay || s.day[t] > toDay || t - last < cooldown || !hit(t) || !tradable(s, t)) continue;
      out.push({ s, t, day: s.day[t] });
      last = t;
    }
  }
  return out.sort((a, b) => a.day - b.day || (a.s.id < b.s.id ? -1 : 1));
}

// The same stock as it stood after bar t.
function until(s, t) {
  const out = { ...s, at: s.at.map(k => k > t ? -1 : k) };
  for (const [key, x] of Object.entries(s)) if (key !== 'at' && ArrayBuffer.isView(x) && x.length === s.c.length) out[key] = x.slice(0, t + 1);
  return out;
}
// Does an outside strategy use bars it could not have seen yet? Take the later bars away in many
// places and ask again about the ten days before: every answer has to stay the same.
export function looksAhead(market, id, given, signals, { probes = 60, seed = 7 } = {}) {
  const family = byId.get(id); if (!family.test) return null;
  const params = settings(id, given), index = marketIndex(market), random = rng(seed), long = market.symbols.filter(s => covered(family, s) && s.c.length > 140);
  for (let n = 0; n < probes && long.length; n++) {
    // Every other place is at or just after a signal, where a rule that peeks gives itself away.
    const near = n % 2 === 0 && signals.length ? signals[random.int(signals.length)] : null, s = near ? near.s : long[random.int(long.length)], t = near ? Math.min(s.c.length - 1, near.t + random.int(3)) : 120 + random.int(s.c.length - 120);
    const then = until(s, t), cut = Object.fromEntries(Object.entries(index).map(([k, a]) => [k, a.slice(0, s.day[t] + 1)]));
    const past = family.test({ s: then, f: features(then), index: cut, params }), now = family.test({ s, f: features(s), index, params });
    for (let k = Math.max(120, t - 9); k <= t; k++) if (!!past(k) !== !!now(k)) return { id: s.id, day: s.day[k] };
  }
  return null;
}
