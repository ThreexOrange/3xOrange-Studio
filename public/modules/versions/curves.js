import { dateOf } from '/app/research.js';
import { num } from '/app/ui.js';

const COLORS = ['var(--viz-2)', 'var(--viz-1)', 'var(--viz-3)', 'var(--viz-5)'];
// Equity of the last few versions on one time axis. A version keeps its colour as long as it is shown.
export function curves(d, most = 4) {
  const list = d.stats.map((s, i) => ({ ...s, i })).filter(s => s.curve.length), pick = list.filter(s => s.i === d.now || s.i >= list.length - most).slice(-most), color = s => s.i === d.now ? 'var(--viz-1)' : COLORS.filter(c => c !== 'var(--viz-1)')[s.i % 3];
  const from = Math.min(...pick.map(s => s.curve[0][0])), to = Math.max(...pick.map(s => s.curve.at(-1)[0])), n = 140, at = k => Math.round(from + (to - from) * k / (n - 1));
  const line = s => { let j = 0; return Array.from({ length: n }, (_, k) => { const day = at(k); while (j + 1 < s.curve.length && s.curve[j + 1][0] <= day) j++; return s.curve[0][0] > day ? null : s.curve[j][1]; }); };
  const series = pick.map(s => ({ name: s.name, color: color(s), width: s.i === d.now ? 2 : 1.5, values: line(s) }));
  return { key: series, spec: { n: pick.length ? n : 1, xLabel: (k, full) => full ? dateOf(at(k)) : dateOf(at(k)).slice(0, 7), series, refs: [{ value: 1 }], format: v => num(v, 2) } };
}
