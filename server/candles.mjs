import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseBars } from './importer.mjs';

const DAY = 86400;
const stamp = date => Date.parse(date + 'T00:00:00Z') / 1000;
export const INTERVALS = ['1h', '4h', '1d', '1w', '1M'];

function group(bars, keyOf) {
  const out = []; let key = null;
  for (const b of bars) {
    const k = keyOf(b.time);
    if (k !== key) { out.push({ ...b }); key = k; continue; }
    const last = out.at(-1);
    last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; last.volume += b.volume; if (b.net !== undefined) last.net += b.net; last.closed = b.closed;
  }
  return out;
}
const week = t => Math.floor((t / DAY + 3) / 7);                 // Monday-based
const month = t => { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

export function available(market, s) {
  const list = ['1d', '1w', '1M'];
  if (market.intraday && s.file && existsSync(join(market.folder, s.file))) list.unshift(...(market.intraday === '1h' ? ['1h'] : []), '4h');
  return list;
}

// Bars up to and including `toDay`. A week or month cut short by `toDay` is marked open.
export function candles(market, s, interval, toDay, { limit = 6000 } = {}) {
  if (interval === '1h' || interval === '4h') {
    if (!available(market, s).includes(interval)) return [];
    const end = stamp(market.dates[toDay]) + DAY;
    const rows = parseBars(join(market.folder, s.file)).filter(r => r.time < end + DAY && (r.session ? r.session <= market.dates[toDay] : r.time < end));
    let bars = rows.map(r => ({ time: Math.round(r.time), open: r.o, high: r.h, low: r.l, close: r.c, volume: r.v, closed: true }));
    if (interval === '4h' && market.intraday === '1h') bars = group(bars, t => Math.floor(t / 14400));
    return bars.slice(-limit);
  }
  const out = [];
  for (let t = 0; t < s.c.length && s.day[t] <= toDay; t++) out.push({ time: stamp(market.dates[s.day[t]]), open: s.o[t], high: s.h[t], low: s.l[t], close: s.c[t], volume: s.v[t], ...(s.net ? { net: s.net[t] } : {}), closed: true });
  if (interval === '1d') return out.slice(-limit);
  const bars = group(out, interval === '1w' ? week : month), next = market.dates[toDay + 1];
  const keyOf = interval === '1w' ? week : month;
  if (bars.length) bars.at(-1).closed = !next || keyOf(stamp(next)) !== keyOf(bars.at(-1).time);
  return bars.slice(-limit);
}

export function ratio(a, b) {
  const right = new Map(b.map(x => [x.time, x])), out = [];
  for (const x of a) {
    const y = right.get(x.time);
    if (!y) continue;
    const open = x.open / y.open, close = x.close / y.close, high = x.high / y.high, low = x.low / y.low;
    out.push({ time: x.time, open, close, high: Math.max(open, close, high, low), low: Math.min(open, close, high, low), volume: 0, closed: x.closed && y.closed });
  }
  return out;
}
