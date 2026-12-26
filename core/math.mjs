// Small numeric toolkit. Windows are trailing: value[t] only ever uses bars up to t.
// `start[t]` is the first bar of the unbroken stretch t belongs to, so no window
// reaches across a data break (missing sessions, an unadjusted corporate action).

export const mean = a => { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : NaN; };
export const median = a => quantile(a, 0.5);
export function quantile(a, q) {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort(), k = (s.length - 1) * q, i = Math.floor(k);
  return i + 1 < s.length ? s[i] + (k - i) * (s[i + 1] - s[i]) : s[i];
}
export const nan = n => new Float64Array(n).fill(NaN);

function prefix(a) {
  const s = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i++) s[i + 1] = s[i] + (Number.isFinite(a[i]) ? a[i] : 0);
  return s;
}

export function rollMean(a, n, start) {
  const s = prefix(a), out = nan(a.length);
  for (let t = n - 1; t < a.length; t++) if (t - n + 1 >= start[t] && Number.isFinite(a[t - n + 1])) out[t] = (s[t + 1] - s[t + 1 - n]) / n;
  return out;
}

// Population standard deviation.
export function rollStd(a, n, start) {
  const s = prefix(a), q = prefix(Float64Array.from(a, x => x * x)), out = nan(a.length);
  for (let t = n - 1; t < a.length; t++) {
    if (t - n + 1 < start[t] || !Number.isFinite(a[t - n + 1])) continue;
    const m = (s[t + 1] - s[t + 1 - n]) / n;
    out[t] = Math.sqrt(Math.max(0, (q[t + 1] - q[t + 1 - n]) / n - m * m));
  }
  return out;
}

// Highest (sign 1) or lowest (sign -1) value of the n bars BEFORE t. The current bar is excluded.
export function priorExtreme(a, n, start, sign = 1) {
  const out = nan(a.length), q = new Int32Array(a.length);
  let head = 0, tail = 0;
  for (let t = 0; t < a.length; t++) {
    if (t > 0 && start[t] !== start[t - 1]) head = tail = 0;
    else if (t > 0) { while (tail > head && sign * a[q[tail - 1]] <= sign * a[t - 1]) tail--; q[tail++] = t - 1; }
    while (tail > head && q[head] < t - n) head++;
    if (t - n >= start[t]) out[t] = a[q[head]];
  }
  return out;
}

export function trueRange(h, l, c, start) {
  const out = nan(c.length);
  for (let t = 0; t < c.length; t++) out[t] = t > start[t] ? Math.max(h[t], c[t - 1]) - Math.min(l[t], c[t - 1]) : h[t] - l[t];
  return out;
}

export function returns(c, start) {
  const out = nan(c.length);
  for (let t = 1; t < c.length; t++) if (t > start[t]) out[t] = c[t] / c[t - 1] - 1;
  return out;
}

export function change(a, n, start) {
  const out = nan(a.length);
  for (let t = n; t < a.length; t++) if (t - n >= start[t]) out[t] = a[t] / a[t - n] - 1;
  return out;
}

// Deterministic random numbers, so every simulated figure can be reproduced from its seed.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  const next = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let spare = null;
  const normal = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u, v, r; do { u = 2 * next() - 1; v = 2 * next() - 1; r = u * u + v * v; } while (!r || r >= 1);
    const k = Math.sqrt(-2 * Math.log(r) / r); spare = v * k; return u * k;
  };
  return { next, normal, int: n => Math.floor(next() * n), pick: a => a[Math.floor(next() * a.length)], range: (a, b) => a + (b - a) * next() };
}

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
