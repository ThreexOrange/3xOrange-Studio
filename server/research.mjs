// Every question a module can ask about a market. All answers stop at `day`; the caller has
// already clamped it to the research date and the seal.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { barAt, features } from '../core/market.mjs';
import { FAMILIES } from '../core/signals.mjs';

// The rules are code, so their text belongs to every result: a strategy that was edited and run
// again is a new trial, and an old entry can say that other rules produced it.
const CORE = new URL('../core/', import.meta.url);
const sign = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const SHOWN = new Set(['report.mjs']);          // only says what came out, so it can change without a new trial
const RULES = sign(readdirSync(CORE).filter(f => f.endsWith('.mjs') && !SHOWN.has(f)).sort().map(f => f + '\n' + readFileSync(new URL(f, CORE), 'utf8').replaceAll('\r\n', '\n')).join('\n'));
// A strategy from a pack also carries the text of that pack; the overview depends on all of them.
export function rules() {
  const packs = FAMILIES.filter(f => f.code), own = Object.fromEntries(FAMILIES.map(f => [f.id, f.code ? sign(RULES + f.code) : RULES]));
  return { ...own, all: packs.length ? sign(RULES + packs.map(f => f.id + f.code).join()) : RULES };
}

export const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const round = (x, k = 4) => Number.isFinite(x) ? Number(x.toPrecision(k)) : null;
const tidy = (a, k = 4) => Array.from(a, x => round(x, k));

export function stockOf(market, id) {
  const s = market.byId.get(String(id || ''));
  if (!s) throw fail('没有这个标的：' + id, 404);
  return s;
}

export function watch(market, day) {
  return (market.focus?.(day) || market.symbols).map(s => {
    const t = barAt(s, day, 10);
    if (t < 0) return null;
    const f = features(s);
    return { id: s.id, name: s.name, sector: s.sector || null, close: round(s.c[t], 6), change: round(f.ret[t]), ret20: round(f.ret20[t]), rv: round(f.rv[t], 3), dv: round(f.dv20[t], 3), stale: s.day[t] < day, spark: tidy(s.c.slice(Math.max(s.start[t], t - 39), t + 1)) };
  }).filter(Boolean);
}
