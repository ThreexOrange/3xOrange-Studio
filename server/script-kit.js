// What a strategy written in the studio finds around it: the bars of one stock as series, the usual
// indicators, orders, and things to draw. This text runs inside the closed-off context together with
// the strategy; nothing of the service itself is within reach from there.
(() => {
  'use strict';
  const { stringify } = JSON, NA = NaN, HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, KEY = /^\w{1,20}$/, SEEN = { marks: 6000, lines: 2000, boxes: 600, labels: 1200 };
  let n = 0, draw = false, given = {}, out = null, clean = null;
  const no = text => { throw new Error(text); }, ok = x => typeof x === 'number' && x === x, series = f => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = f(i); return a; };
  const list = (x, who) => typeof x === 'number' ? { get: () => x } : x && typeof x.length === 'number' ? { get: i => { const v = x[i]; return typeof v === 'number' ? v : NA; } } : no(`${who} 需要一个序列，例如 close`);
  const span = (k, who) => Number.isInteger(k) && k > 0 ? k : no(`${who} 的长度要是正整数，现在是 ${k}`);
  const at = (i, who) => Number.isInteger(i) && i >= 0 && i < n ? i : no(`${who} 的第一个数是第几根 K 线，要在 0 到 ${n - 1} 之间，现在是 ${i}`);
  const paint = (c, d) => typeof c === 'string' && HEX.test(c) ? c : c === undefined || c === null ? d : no(`颜色要写成 '#2962ff'，现在是 ${c}`);
  const words = (x, max = 120) => String(x ?? '').slice(0, max);

  // ---------- indicators ----------
  // They follow TradingView: a value appears once there are enough bars, ema and rma start from a plain average.
  const smooth = (src, length, alpha, who) => { const s = list(src, who); span(length, who); let sum = 0, have = 0, prev = NA; return series(i => { const v = s.get(i); if (!ok(v)) return prev; if (have < length) { sum += v; if (++have < length) return NA; return prev = sum / length; } return prev = alpha * v + (1 - alpha) * prev; }); };
  const windowed = (src, length, who, f) => { const s = list(src, who); span(length, who); const w = new Float64Array(length); return series(i => { if (i < length - 1) return NA; for (let k = 0; k < length; k++) { const v = s.get(i - length + 1 + k); if (!ok(v)) return NA; w[k] = v; } return f(w); }); };
  const total = w => { let sum = 0; for (let k = 0; k < w.length; k++) sum += w[k]; return sum; };
  const pairs = (a, b, who, f) => { const x = list(a, who), y = list(b, who), r = new Array(n); for (let i = 0; i < n; i++) { const now = [x.get(i), y.get(i)], was = i ? [x.get(i - 1), y.get(i - 1)] : [NA, NA]; r[i] = ok(now[0]) && ok(now[1]) && ok(was[0]) && ok(was[1]) && f(now[0], now[1], was[0], was[1]); } return r; };
  // Of equal highs the last one counts, as on TradingView. The value stands on the bar that confirms it.
  const pivot = (src, left, right, k, who) => { const s = list(src, who); span(left, who); span(right, who); return series(i => { const m = i - right; if (m < left) return NA; const p = s.get(m) * k; if (!ok(p)) return NA; for (let q = m - left; q <= i; q++) { const v = s.get(q) * k; if (!ok(v) || (q < m ? v > p : q > m && v >= p)) return NA; } return s.get(m); }); };
  const ranges = () => series(i => { const { high, low, close } = globalThis.bar.series; return i ? Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1])) : high[i] - low[i]; });
  const ta = Object.freeze({
    sma: (x, k) => windowed(x, k, 'ta.sma', w => total(w) / w.length), sum: (x, k) => windowed(x, k, 'ta.sum', total),
    ema: (x, k) => smooth(x, k, 2 / (k + 1), 'ta.ema'), rma: (x, k) => smooth(x, k, 1 / k, 'ta.rma'),
    wma: (x, k) => windowed(x, k, 'ta.wma', w => { let a = 0; for (let i = 0; i < w.length; i++) a += w[i] * (i + 1); return a / (w.length * (w.length + 1) / 2); }),
    stdev: (x, k) => windowed(x, k, 'ta.stdev', w => { const m = total(w) / w.length; let a = 0; for (let i = 0; i < w.length; i++) a += (w[i] - m) ** 2; return Math.sqrt(a / w.length); }),
    highest: (x, k) => windowed(x, k, 'ta.highest', w => Math.max(...w)), lowest: (x, k) => windowed(x, k, 'ta.lowest', w => Math.min(...w)),
    tr: ranges, atr: k => smooth(ranges(), k, 1 / k, 'ta.atr'),
    rsi: (x, k) => { const s = list(x, 'ta.rsi'), move = series(i => i ? s.get(i) - s.get(i - 1) : NA), up = smooth(move.map(v => Math.max(v, 0)), k, 1 / k, 'ta.rsi'), down = smooth(move.map(v => Math.max(-v, 0)), k, 1 / k, 'ta.rsi'); return series(i => down[i] === 0 ? 100 : 100 - 100 / (1 + up[i] / down[i])); },
    change: (x, k = 1) => { const s = list(x, 'ta.change'); span(k, 'ta.change'); return series(i => i >= k ? s.get(i) - s.get(i - k) : NA); },
    crossover: (a, b) => pairs(a, b, 'ta.crossover', (x, y, p, q) => x > y && p <= q), crossunder: (a, b) => pairs(a, b, 'ta.crossunder', (x, y, p, q) => x < y && p >= q), cross: (a, b) => pairs(a, b, 'ta.cross', (x, y, p, q) => x > y && p <= q || x < y && p >= q),
    pivothigh: (x, left, right) => pivot(x, left, right, 1, 'ta.pivothigh'), pivotlow: (x, left, right) => pivot(x, left, right, -1, 'ta.pivotlow')
  });

  // ---------- what the user may set ----------
  const own = (id, name) => { if (!KEY.test(id || '')) no(`参数“${name || id}”的第一个字段是它的代号，只能用字母、数字和下划线`); if (out.params.some(p => p.id === id) || out.switches.some(p => p.id === id)) no(`有两个参数都叫 ${id}`); };
  const input = Object.freeze({
    number(id, name, value, { min, max, step, unit, note } = {}) {
      own(id, name); if (!ok(value)) no(`参数“${name}”需要一个默认值`); const whole = Number.isInteger(value);
      const p = { id, name: words(name, 40), value, min: min ?? Math.min(value, whole ? 1 : 0), max: max ?? Math.max(10, Math.abs(value) * 10), step: step ?? (whole ? 1 : 0.1), unit: unit && words(unit, 12), note: note && words(note, 120) }; if (![p.min, p.max, p.step].every(ok) || p.min > value || p.max < value) no(`参数“${name}”的默认值要在 min 和 max 之间`);
      out.params.push(p); const v = given.params?.[id]; return ok(v) ? v : value;
    },
    choice(id, name, options, first = 0) { own(id, name); if (!Array.isArray(options) || options.length < 2 || options[first] === undefined) no(`参数“${name}”至少要有两个选项`); out.params.push({ id, name: words(name, 40), value: first, min: 0, max: options.length - 1, step: 1, options: options.map(o => words(o, 40)) }); return options[given.params?.[id]] ?? options[first]; },
    switch(id, name, on = true) { own(id, name); out.switches.push({ id, name: words(name, 40), value: !!on }); const v = given.switches?.[id]; return typeof v === 'boolean' ? v : !!on; }
  });
  // The first line says which of the two it is: an indicator only draws, a strategy also trades and is judged.
  function begin(kind, name, idea) { if (out.kind) no('indicator() 或 strategy() 只写一次'); if (!words(name).trim()) no(`${kind}('名称') 里要写名称`); out.kind = kind; out.name = words(name, 40).trim(); out.idea = words(idea, 200); }
  const indicator = (name, { idea } = {}) => begin('indicator', name, idea);
  function strategy(name, { idea, misses, money } = {}) { begin('strategy', name, idea); if (misses) out.misses = { days: +misses.days || 60, times: +misses.times || 1.5 }; if (money) out.money = { start: +money.start || 100000, maxWeight: +money.maxWeight || 0.2 }; }

  // ---------- orders ----------
  // Decided at the close of bar i, filled at the next open. A bar still in the making decides nothing.
  function order(who, side, i, { stop, target, rr, text } = {}) {
    at(i, who); if (out.kind === 'indicator') no(`指标只画图和提示，不能用 ${who}()。要有进出场，把第一行的 indicator 改成 strategy`); for (const [k, v] of [['stop', stop], ['target', target], ['rr', rr]]) if (v !== undefined && !ok(v)) no(`${who} 的 ${k} 不是数字（第 ${i} 根）`);
    if (rr !== undefined && (stop === undefined || !(rr > 0))) no(`${who} 用 rr 时要同时给 stop，rr 要大于 0`);
    if (globalThis.confirmed[i] && !out.orders.some(o => o.i === i)) out.orders.push({ i, side, stop, target, rr, text: text && words(text, 60) });
  }

  // ---------- drawing ----------
  const STYLES = ['solid', 'dashed', 'dotted'], one = (x, all, d, what) => x === undefined ? d : all.includes(x) ? x : no(`${what} 只能是 ${all.join('、')}`), put = (kind, x) => { if (draw) out[kind].push(x); };
  const known = v => ok(v) ? v : null;
  function plot(values, name, { color, width = 1, style, pane = false, unit } = {}) {
    const s = list(values, 'plot'), id = out.plots.length; if (id >= 24) no('最多画 24 条线');
    const p = { name: words(name, 24), color: paint(color, null), width: Math.max(1, Math.min(4, width)), style: one(style, ['line', 'cross', 'columns'], 'line', 'plot 的 style'), pane: !!pane, unit: unit && words(unit, 6), values: [] };
    if (draw) for (let i = 0; i < n; i++) { const v = s.get(i); p.values.push(ok(v) ? +v.toPrecision(8) : null); } out.plots.push(p); return id;
  }
  function fill(a, b, color) { if (!out.plots[a] || !out.plots[b]) no('fill 的前两个要是 plot 返回的值'); if (draw) out.fills.push({ a, b, color: paint(color, '#2962ff14') }); }
  function mark(i, text, { side, shape, color, textColor } = {}) { at(i, 'mark'); put('marks', { i, text: words(text, 16), side: one(side, ['below', 'above'], 'below', 'mark 的 side'), shape: one(shape, ['label', 'circle'], 'label', 'mark 的 shape'), color: paint(color, '#2563eb'), textColor: paint(textColor, null) }); }
  function line(i1, p1, i2, p2, { color, width = 2, style } = {}) { at(i1, 'line'); if (!Number.isInteger(i2)) no('line 的第三个数是第几根 K 线'); if (ok(p1) && ok(p2)) put('lines', { i1, p1, i2: Math.min(i2, n + 200), p2, color: paint(color, '#2563eb'), width: Math.max(1, Math.min(6, width)), style: one(style, STYLES, 'solid', 'line 的 style') }); }
  function box(i1, top, i2, bottom, { color } = {}) { at(i1, 'box'); if (!Number.isInteger(i2)) no('box 的第三个数是第几根 K 线'); if (ok(top) && ok(bottom)) put('boxes', { i1, top: Math.max(top, bottom), i2: Math.min(i2, n + 200), bottom: Math.min(top, bottom), color: paint(color, '#2563eb1a') }); }
  function label(i, price, text, { side, color, textColor, tip } = {}) { at(i, 'label'); if (ok(price)) put('labels', { i, price, text: words(text, 200), side: one(side, ['right', 'above', 'below'], 'right', 'label 的 side'), color: paint(color, '#2563eb'), textColor: paint(textColor, null), tip: tip && words(tip, 300) }); }
  function panel(title, note, rows = []) { if (!Array.isArray(rows)) no('panel 的第三个是表格的行，例如 [["做多", "等待突破"]]'); if (draw) out.panel = { title: words(title, 24), note: words(note, 24), rows: rows.slice(0, 12).map(([k, v, c]) => [words(k, 24), words(v, 40), paint(c, null)]) }; }
  function alert(i, text) { at(i, 'alert'); if (globalThis.confirmed[i]) put('alerts', { i, text: words(text, 80) }); }
  // As many decimals as the prices really carry.
  let places = 2; const price = x => ok(x) ? x.toFixed(places) : '—';
  const count = (o, h, l, c) => { const now = c[n - 1], most = now >= 10 ? 2 : now >= 1 ? 4 : 6; let p = 2; for (let i = Math.max(0, n - 300); i < n; i++) for (const v of [o[i], h[i], l[i], c[i]]) while (p < most && Math.abs(v * 10 ** p - Math.round(v * 10 ** p)) > 1e-6 * Math.max(1, v * 10 ** p)) p++; return p; };
  function log(...x) { if (draw && out.logs.length < 60) out.logs.push(x.map(v => typeof v === 'string' ? v : ok(v) ? String(+v.toPrecision(8)) : v !== v ? 'na' : stringify(v)).join(' ').slice(0, 300)); }

  const same = name => () => no(`策略里不能用 ${name}：同样的行情每次都要得到同样的结果`); Math.random = same('Math.random'); delete globalThis.Date;
  const tools = { ta, input, indicator, strategy, plot, fill, mark, line, box, label, panel, alert, log, price, na: NA, isna: x => !ok(x), nz: (x, d = 0) => ok(x) ? x : d, each: f => { for (let i = 0; i < n; i++) f(i); }, long: (i, o) => order('long', 1, i, o), short: (i, o) => order('short', -1, i, o), flat: (i, text) => order('flat', 0, i, { text }) };
  for (const [k, value] of Object.entries(tools)) Object.defineProperty(globalThis, k, { value, writable: false, configurable: true });
  return {
    // Empty series of the right length; the caller fills them in before `begin`.
    room(length) { n = length; const make = () => new Float64Array(n); return clean = { open: make(), high: make(), low: make(), close: make(), volume: make(), time: make() }; },
    begin(json, openEnd) {
      given = JSON.parse(json); draw = !!given.draw; out = { params: [], switches: [], orders: [], plots: [], fills: [], marks: [], lines: [], boxes: [], labels: [], alerts: [], logs: [], panel: null };
      const { open, high, low, close, volume, time } = clean; places = n ? count(open, high, low, close) : 2;
      const all = { open, high, low, close, volume, time, hl2: series(i => (high[i] + low[i]) / 2), hlc3: series(i => (high[i] + low[i] + close[i]) / 3), ohlc4: series(i => (open[i] + high[i] + low[i] + close[i]) / 4), confirmed: Array.from({ length: n }, (_, i) => !(openEnd && i === n - 1)), count: n, last: n - 1, bar: { series: { high, low, close } } };
      for (const [k, value] of Object.entries(all)) Object.defineProperty(globalThis, k, { value, writable: false, configurable: true });
    },
    end() { for (const [k, max] of Object.entries(SEEN)) if (out[k].length > max) out[k] = out[k].slice(-max); const { params, switches, orders, kind, name, idea, misses, money } = out; return stringify(draw ? out : given.about ? { params, switches, orders, kind, name, idea, misses, money } : { orders }); }
  };
})()
