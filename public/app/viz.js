// Small SVG charts shared by the research modules. One axis per plot, thin marks, a legend
// from two series up, hover and keyboard readouts, and a table behind every figure.
import { h, s, icon } from './ui.js';

export const linear = (lo, hi, a, b) => { const k = hi === lo ? 0 : (b - a) / (hi - lo), f = x => a + (x - lo) * k; f.invert = p => k ? lo + (p - a) / k : lo; return f; };
export function ticks(lo, hi, n = 4) {
  if (!(hi > lo)) return [lo];
  // One mark says nothing about the scale, so a coarse step gives way to a finer one.
  const raw = (hi - lo) / n, base = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * base >= raw) * base, out = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : Number(v.toPrecision(12)));
  return out.length < 2 && n < 9 ? ticks(lo, hi, n + 1) : out;
}
const finite = a => a.filter(Number.isFinite);
const span = (values, { zero = false, pad = 0.06 } = {}) => { const v = finite(values); if (!v.length) return [0, 1]; let lo = Math.min(...v), hi = Math.max(...v); if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); } if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; } const p = (hi - lo) * pad; return [zero && lo === 0 ? 0 : lo - p, zero && hi === 0 ? 0 : hi + p]; };

export const legend = items => h('ul.legend', items.map(i => h('li', h('i', { className: i.shape || 'line', style: { '--key': i.color } }), i.name)));

// A titled figure. `table` returns { head, rows } so every number is reachable without hovering.
export function figure(title, { note, key, table, tools, className = '' } = {}) {
  const body = h('div.figure-body'), view = h('div.figure-table', { hidden: true }), toggle = table && h('button.icon-btn.small', { type: 'button', title: '看数据表', 'aria-label': title + '：看数据表', 'aria-pressed': 'false' }, icon('table', 14));
  const el = h('figure.figure', { className: 'figure ' + className }, h('figcaption', h('span', title), h('span.figure-tools', tools, toggle)), note && h('p.figure-note', note), key && legend(key), body, view);
  if (toggle) toggle.onclick = () => {
    const show = view.hidden; view.hidden = !show; body.hidden = show; toggle.setAttribute('aria-pressed', String(show));
    if (show) { const t = table(); view.replaceChildren(t ? h('table.grid-table', h('thead', h('tr', t.head.map((x, i) => h('th', { className: i ? 'right' : '' }, x)))), h('tbody', t.rows.map(r => h('tr', r.map((x, i) => h('td', { className: i ? 'right' : '' }, x)))))) : h('p.muted', '没有数据')); }
  };
  return { el, body, table, note: text => { el.querySelector('.figure-note')?.remove(); if (text) el.firstElementChild.after(h('p.figure-note', text)); } };
}

// Draws into an SVG that follows its box. `draw(ctx)` gets { w, h, svg, tip } and is called again on resize.
export function plot(host, draw, { height, label } = {}) {
  const svg = s('svg', { role: 'img', 'aria-label': label || '' }), tip = h('div.viz-tip', { hidden: true }), box = h('div.viz', { style: { height: height ? height + 'px' : null } }, svg, tip);
  host.append(box);
  let w = 0, hgt = 0, live = true;
  const show = (x, y, title, rows) => {
    tip.replaceChildren(title && h('strong', title), ...rows.map(r => h('span', r.color && h('i', { style: { background: r.color } }), h('b', r.value), r.name)));
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(0, Math.min(w - tw, x + 12 + tw > w ? x - tw - 12 : x + 12)) + 'px'; tip.style.top = Math.max(-6, Math.min(hgt - th, y - th / 2)) + 'px';
  };
  const redraw = () => { if (!live) return; w = box.clientWidth; hgt = box.clientHeight; if (w < 24 || hgt < 16) return; svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`); svg.setAttribute('width', w); svg.setAttribute('height', hgt); svg.replaceChildren(); tip.hidden = true; draw({ w, h: hgt, svg, tip: show, hide: () => { tip.hidden = true; } }); };
  const watch = new ResizeObserver(() => { if (box.clientWidth !== w || box.clientHeight !== hgt) redraw(); });
  watch.observe(box); redraw();
  return { el: box, redraw, destroy() { live = false; watch.disconnect(); box.remove(); } };
}
// Module bodies are rebuilt often; a plot whose box left the page stops itself with the observer.
const gutter = (labels, min = 26) => Math.max(min, Math.ceil(Math.max(...labels.map(t => String(t).length)) * 6.3) + 8);

/* spec: { x:[labels] | n, xLabel(i), series:[{name,color,values,area,dash,width}], bands:[{lo,hi,color,opacity}], format, zero, min, max, log,
 *         refs:[{value,label}], strip:{states,colors,names}, cursor, onPick(i), shade:{from,label}, ticks } */
export function lineChart(host, spec, options = {}) {
  let hoverAt = null;
  return plot(host, ({ w, h: H, svg, tip, hide }) => {
    const n = spec.n ?? spec.x.length, fmt = spec.format || (v => String(v)), log = spec.log, f = v => log ? Math.log(v) : v;
    const all = [...spec.series.flatMap(l => l.values), ...(spec.bands || []).flatMap(b => [...b.lo, ...b.hi]), ...(spec.refs || []).map(r => r.value)].filter(v => Number.isFinite(v) && (!log || v > 0));
    let [lo, hi] = span(all.map(f), { zero: spec.zero, pad: spec.pad }); if (spec.min !== undefined) lo = f(spec.min); if (spec.max !== undefined) hi = f(spec.max);
    const count = Math.max(2, Math.min(5, Math.floor(H / 34))), powers = log && [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter(v => f(v) >= lo && f(v) <= hi);
    const marks = spec.ticks || (!log ? ticks(lo, hi, count) : powers.length > 2 ? powers : ticks(Math.exp(lo), Math.exp(hi), count).filter(v => v > 0)), left = Math.max(spec.left || 0, marks.length ? gutter(marks.map(fmt)) : 2), strip = spec.strip ? 9 : 0, bottom = H - (spec.hideX ? 4 : 17) - strip, right = w - (spec.rightPad ?? 8), top = 8;
    const X = linear(0, Math.max(1, n - 1), left, right), Y = linear(lo, hi, bottom, top), y = v => Y(f(v));
    let room = Infinity; for (const m of marks) { svg.append(s('line', { class: 'viz-grid', x1: left, x2: right, y1: y(m), y2: y(m) })); if (room - y(m) >= 11) { room = y(m); svg.append(s('text', { class: 'viz-text', x: left - 6, y: y(m) + 3.5, 'text-anchor': 'end' }, fmt(m))); } }
    if (!spec.hideX) { const count = Math.max(2, Math.min(7, Math.floor((right - left) / 78))); for (let k = 0; k < count; k++) { const i = Math.round(k * (n - 1) / (count - 1)); svg.append(s('text', { class: 'viz-text', x: X(i), y: H - 4, 'text-anchor': k ? k === count - 1 ? 'end' : 'middle' : 'start' }, spec.xLabel(i))); } }
    const every = Math.max(1, Math.floor(n / Math.max(1, right - left) / 0.7));
    const trace = values => { let d = '', pen = false; for (let i = 0; i < n; i += i + every < n || i === n - 1 ? every : n - 1 - i) { const v = values[i]; if (!Number.isFinite(v) || log && v <= 0) { pen = false; continue; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; } return d; };
    if (spec.shade) { const x = X(Math.min(n - 1, spec.shade.from)); svg.append(s('rect', { class: 'viz-shade', x, y: top, width: Math.max(0, right - x), height: bottom - top })); }
    for (const b of spec.bands || []) { const up = [], down = []; for (let i = 0; i < n; i++) if (Number.isFinite(b.lo[i]) && Number.isFinite(b.hi[i])) { up.push(X(i).toFixed(1) + ' ' + y(b.hi[i]).toFixed(1)); down.unshift(X(i).toFixed(1) + ' ' + y(b.lo[i]).toFixed(1)); } if (up.length) svg.append(s('path', { d: 'M' + up.concat(down).join('L') + 'Z', style: `fill:${b.color};opacity:${b.opacity ?? 0.14}` })); }
    for (const r of spec.refs || []) svg.append(s('line', { class: 'viz-ref', x1: left, x2: right, y1: y(r.value), y2: y(r.value) }), r.label && s('text', { class: 'viz-text', x: right, y: y(r.value) - 4, 'text-anchor': 'end' }, r.label));
    for (const l of spec.series) { const d = trace(l.values); if (l.area && d) { const first = l.values.findIndex(Number.isFinite), base = Y(Math.max(lo, Math.min(hi, f(log ? Math.exp(lo) : 0)))); svg.append(s('path', { d: d + `L${X(n - 1).toFixed(1)} ${base}L${X(first).toFixed(1)} ${base}Z`, style: `fill:${l.color};opacity:.12` })); } svg.append(s('path', { d, class: 'viz-line', style: `stroke:${l.color};stroke-width:${l.width || 2}${l.dash ? ';stroke-dasharray:6 4' : ''}` })); }
    if (spec.strip) { const { states, colors } = spec.strip; for (let i = 0; i < n;) { let j = i; while (j + 1 < n && states[j + 1] === states[i]) j++; if (states[i] >= 0) svg.append(s('rect', { x: X(i), y: bottom + 3, width: Math.max(1, X(Math.min(n - 1, j + 1)) - X(i)), height: 5, style: `fill:${colors[states[i]]}` })); i = j + 1; } }
    if (spec.cursor !== undefined && spec.cursor !== null) svg.append(s('line', { class: 'viz-cursor', x1: X(spec.cursor), x2: X(spec.cursor), y1: top - 4, y2: bottom + strip }));
    svg.points = () => ({ left, right, n, x: Array.from({ length: n }, (_, i) => spec.xLabel(i, true)), series: spec.series.map(l => ({ name: l.name, color: l.color, values: Array.from(l.values, x => Number.isFinite(x) ? (l.format || fmt)(x) : '—') })) });
    const cross = s('line', { class: 'viz-cross', y1: top, y2: bottom, visibility: 'hidden' }), dots = spec.series.map(l => s('circle', { r: 4, class: 'viz-dot', style: `fill:${l.color}`, visibility: 'hidden' })), hit = s('rect', { class: 'viz-hit', x: left, y: 0, width: Math.max(1, right - left), height: H, tabindex: 0, 'aria-label': '用左右方向键逐点查看' });
    svg.append(cross, ...dots, hit);
    const at = i => {
      hoverAt = i; cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
      spec.series.forEach((l, k) => { const v = l.values[i], on = Number.isFinite(v) && (!log || v > 0); dots[k].setAttribute('visibility', on ? 'visible' : 'hidden'); if (on) { dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', y(v)); } });
      tip(X(i), H / 2, spec.xLabel(i, true), [...spec.series.map(l => ({ color: l.color, name: l.name, value: Number.isFinite(l.values[i]) ? (l.format || fmt)(l.values[i]) : '—' })), ...(spec.extra?.(i) || []), ...(spec.strip && spec.strip.states[i] >= 0 ? [{ color: spec.strip.colors[spec.strip.states[i]], name: '', value: spec.strip.names[spec.strip.states[i]] }] : [])]);
    };
    const near = e => Math.max(0, Math.min(n - 1, Math.round(X.invert(e.clientX - svg.getBoundingClientRect().left))));
    const off = () => { hoverAt = null; cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); hide(); };
    hit.addEventListener('pointermove', e => at(near(e))); hit.addEventListener('pointerleave', off);
    // Every pick may redraw this very chart, so a drag listens on the window and not on the picture.
    if (spec.onPick) {
      hit.style.touchAction = 'none';
      hit.addEventListener('pointerdown', e => {
        if (e.button) return;
        const { left: x0 } = svg.getBoundingClientRect(), pick = e => spec.onPick(Math.max(0, Math.min(n - 1, Math.round(X.invert(e.clientX - x0)))));
        const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); }, move = e => { if (e.buttons & 1) pick(e); else end(); };
        addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); pick(e);
      });
    }
    hit.addEventListener('blur', off);
    hit.addEventListener('keydown', e => { const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -20, PageDown: 20 }[e.key]; if (e.key === 'Enter' && hoverAt !== null) spec.onPick?.(hoverAt); if (!step) return; e.preventDefault(); at(Math.max(0, Math.min(n - 1, (hoverAt ?? spec.cursor ?? n - 1) + step))); });
  }, options);
}

/* spec: { categories, series:[{name,color,values}], format, refs, labels:true, colorOf(i) } */
export function columnChart(host, spec, options = {}) {
  return plot(host, ({ w, h: H, svg, tip, hide }) => {
    const fmt = spec.format || (v => String(v)), [lo, hi] = span([...spec.series.flatMap(l => l.values), 0], { zero: true, pad: spec.labels ? 0.14 : 0.06 }), marks = ticks(lo, hi, Math.max(2, Math.min(4, Math.floor(H / 40)))), left = spec.bare ? 4 : gutter(marks.map(fmt)), bottom = H - 18, right = w - 4, Y = linear(lo, hi, bottom, 10), n = spec.categories.length, band = (right - left) / n, k = spec.series.length, bar = Math.min(24, (band * 0.74 - 2 * (k - 1)) / k);
    if (!spec.bare) for (const m of marks) svg.append(s('line', { class: 'viz-grid', x1: left, x2: right, y1: Y(m), y2: Y(m) }), s('text', { class: 'viz-text', x: left - 6, y: Y(m) + 3.5, 'text-anchor': 'end' }, fmt(m)));
    const skip = Math.ceil(Math.max(...spec.categories.map(c => String(c).length)) * 6.6 / band);
    spec.categories.forEach((name, i) => {
      const mid = left + band * (i + 0.5), group = s('g', { tabindex: 0, class: 'viz-group', 'aria-label': `${name}：${spec.series.map(l => l.name + ' ' + fmt(l.values[i])).join('，')}` });
      spec.series.forEach((l, j) => {
        const v = l.values[i]; if (!Number.isFinite(v)) return;
        const x = mid - (k * bar + 2 * (k - 1)) / 2 + j * (bar + 2), a = Y(0), b = Y(v), tall = Math.abs(a - b), r = Math.min(4, bar / 2, tall), color = spec.colorOf ? spec.colorOf(i, j) : l.color;
        group.append(s('path', { d: v >= 0 ? `M${x} ${a}V${b + r}Q${x} ${b} ${x + r} ${b}H${x + bar - r}Q${x + bar} ${b} ${x + bar} ${b + r}V${a}Z` : `M${x} ${a}V${b - r}Q${x} ${b} ${x + r} ${b}H${x + bar - r}Q${x + bar} ${b} ${x + bar} ${b - r}V${a}Z`, style: `fill:${color}` }));
        if (spec.labels && k === 1 && band > 26 && v) group.append(s('text', { class: 'viz-text strong', x: mid, y: v >= 0 ? b - 5 : b + 13, 'text-anchor': 'middle' }, (spec.labelFormat || fmt)(v)));
      });
      if (i % skip === 0) group.append(s('text', { class: 'viz-text', x: mid, y: H - 4, 'text-anchor': 'middle' }, name));
      const over = s('rect', { class: 'viz-hit', x: left + band * i, y: 0, width: band, height: H }); group.append(over); svg.append(group);
      const on = () => tip(mid, H / 2, spec.titleOf ? spec.titleOf(i) : name, [...spec.series.map(l => ({ color: spec.colorOf ? spec.colorOf(i, 0) : l.color, name: l.name, value: fmt(l.values[i]) })), ...(spec.extra?.(i) || [])]);
      over.addEventListener('pointermove', on); over.addEventListener('pointerleave', hide); group.addEventListener('focus', on); group.addEventListener('blur', hide);
      if (spec.onPick) { over.style.cursor = 'pointer'; over.addEventListener('click', () => spec.onPick(i)); }
    });
    if (lo < 0) svg.append(s('line', { class: 'viz-zero', x1: left, x2: right, y1: Y(0), y2: Y(0) }));
    for (const r of spec.refs || []) svg.append(s('line', { class: 'viz-ref', x1: left, x2: right, y1: Y(r.value), y2: Y(r.value) }), s('text', { class: 'viz-text', x: right, y: Y(r.value) - 4, 'text-anchor': 'end' }, r.label));
  }, options);
}

/* A cloud of points: { points:[{ x, y, color, title, rows }], xFormat, yFormat, xName, fit:{slope,base}, onPick(point) } */
export function scatterChart(host, spec, options = {}) {
  return plot(host, ({ w, h: H, svg, tip, hide }) => {
    const { points: all, xFormat: fx, yFormat: fy } = spec; if (!all.length) return;
    const [x0, x1] = span(all.map(p => p.x), { zero: true, pad: 0.03 }), [y0, y1] = span(all.map(p => p.y), { zero: true, pad: 0.06 }), marks = ticks(y0, y1, Math.max(2, Math.min(4, Math.floor(H / 38)))), left = gutter(marks.map(fy)), right = w - 6, bottom = H - 18, X = linear(x0, x1, left, right), Y = linear(y0, y1, bottom, 8), size = all.length > 600 ? 2 : 2.75;
    for (const m of marks) svg.append(s('line', { class: 'viz-grid', x1: left, x2: right, y1: Y(m), y2: Y(m) }), s('text', { class: 'viz-text', x: left - 6, y: Y(m) + 3.5, 'text-anchor': 'end' }, fy(m)));
    const along = ticks(x0, x1, Math.max(2, Math.min(6, Math.floor((right - left) / 64)))); along.forEach((m, i) => svg.append(s('text', { class: 'viz-text', x: X(m), y: H - 4, 'text-anchor': i ? X(m) > right - 14 ? 'end' : 'middle' : X(m) < left + 12 ? 'start' : 'middle' }, fx(m))));
    if (y0 < 0) svg.append(s('line', { class: 'viz-zero', x1: left, x2: right, y1: Y(0), y2: Y(0) }));
    const cloud = s('g', { class: 'viz-cloud' }); for (const p of all) cloud.append(s('circle', { cx: X(p.x).toFixed(1), cy: Y(p.y).toFixed(1), r: size, style: `fill:${p.color}` }, s('title', `${p.title}：${fx(p.x)}，${fy(p.y)}`))); svg.append(cloud);
    if (spec.fit) { const at = x => Math.max(y0, Math.min(y1, spec.fit.base + spec.fit.slope * x)); svg.append(s('line', { class: 'viz-fit', x1: X(x0), x2: X(x1), y1: Y(at(x0)), y2: Y(at(x1)) })); }
    const ring = s('circle', { r: 5, class: 'viz-ring', visibility: 'hidden' }), hit = s('rect', { class: 'viz-hit', x: left, y: 0, width: Math.max(1, right - left), height: bottom }); svg.append(ring, hit); let now = null;
    hit.addEventListener('pointermove', e => { const b = svg.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top; let best = null, d = 400; for (const p of all) { const q = (X(p.x) - px) ** 2 + (Y(p.y) - py) ** 2; if (q < d) { d = q; best = p; } } now = best; hit.style.cursor = best && spec.onPick ? 'pointer' : ''; if (!best) { ring.setAttribute('visibility', 'hidden'); hide(); return; } ring.setAttribute('cx', X(best.x)); ring.setAttribute('cy', Y(best.y)); ring.setAttribute('visibility', 'visible'); tip(X(best.x), Y(best.y), best.title, best.rows); });
    hit.addEventListener('pointerleave', () => { now = null; ring.setAttribute('visibility', 'hidden'); hide(); }); hit.addEventListener('click', () => now && spec.onPick?.(now));
  }, options);
}

/* Point with interval, one row each: { rows:[{label,sub,value,lo,hi,color,note}], ref:{value,label}, format, log }
 * `fill` spreads the rows over the room there is; tight ones leave out their second line. */
export function forest(host, spec, { row: tall = 30, label, fill = false } = {}) {
  return plot(host, ({ w, h: H, svg, tip, hide }) => {
    const row = fill ? Math.max(16, Math.min(66, (H - 22) / spec.rows.length)) : tall;
    const f = v => spec.log ? Math.log(Math.max(v, spec.floor || 0.05)) : v, known = spec.rows.flatMap(r => [r.value, r.lo, r.hi]).filter(Number.isFinite), [lo, hi] = span([...known, spec.ref?.value].filter(Number.isFinite).map(f), { pad: 0.08 }), left = Math.min(w * 0.42, spec.labelWidth || 118), right = w - 64, X = linear(lo, hi, left + 8, right), x = v => X(f(v));
    if (spec.ref) svg.append(s('line', { class: 'viz-ref', x1: x(spec.ref.value), x2: x(spec.ref.value), y1: 2, y2: H - 18 }), s('text', { class: 'viz-text', x: x(spec.ref.value), y: H - 5, 'text-anchor': 'middle' }, spec.ref.label));
    spec.rows.forEach((r, i) => {
      const y = i * row + row / 2 + 2, g = s('g', { tabindex: 0, class: 'viz-group', 'aria-label': `${r.label} ${spec.format(r.value)}` });
      g.append(s('text', { class: 'viz-text strong', x: 0, y: y + (r.sub && row >= 28 ? -3 : 4) }, r.label)); if (r.sub && row >= 28) g.append(s('text', { class: 'viz-text', x: 0, y: y + 12 }, r.sub));
      if (Number.isFinite(r.lo) && Number.isFinite(r.hi)) g.append(s('line', { x1: x(r.lo), x2: x(r.hi), y1: y, y2: y, style: `stroke:${r.color};stroke-width:2;stroke-linecap:round;opacity:.55` }));
      if (Number.isFinite(r.value)) g.append(s('circle', { cx: x(r.value), cy: y, r: 5, class: 'viz-dot', style: `fill:${r.color}` }));
      g.append(s('text', { class: 'viz-text strong', x: w, y: y + 4, 'text-anchor': 'end' }, Number.isFinite(r.value) ? spec.format(r.value) : r.empty || '—'));
      const over = s('rect', { class: 'viz-hit', x: 0, y: y - row / 2, width: w, height: row }); g.append(over); svg.append(g);
      const on = () => tip(Number.isFinite(r.value) ? x(r.value) : left, y, r.label, [{ color: r.color, value: Number.isFinite(r.value) ? spec.format(r.value) : '—', name: '' }, Number.isFinite(r.lo) && { value: `${spec.format(r.lo)} 至 ${spec.format(r.hi)}`, name: '90% 区间' }, r.note && { value: r.note, name: '' }].filter(Boolean));
      over.addEventListener('pointermove', on); over.addEventListener('pointerleave', hide); g.addEventListener('focus', on); g.addEventListener('blur', hide);
    });
  }, { height: fill ? undefined : spec.rows.length * tall + 24, label });
}

// Colour for a signed value: blue above, orange below, neutral in the middle.
export const diverge = (v, top) => { if (!Number.isFinite(v)) return 'var(--sunk)'; const t = Math.min(1, Math.abs(v) / (top || 1)); return `color-mix(in oklab, ${v >= 0 ? 'var(--viz-1)' : 'var(--viz-2)'} ${Math.round(12 + t * 70)}%, var(--panel))`; };

export function spark(values, { w = 72, h: H = 20, color = 'var(--ink2)', base } = {}) {
  const v = values.filter(Number.isFinite), el = s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}`, class: 'spark', 'aria-hidden': 'true' });
  if (v.length < 2) return el;
  const lo = Math.min(...v, ...(base !== undefined ? [base] : [])), hi = Math.max(...v, ...(base !== undefined ? [base] : [])), X = linear(0, values.length - 1, 1.5, w - 1.5), Y = linear(lo, hi === lo ? lo + 1 : hi, H - 2, 2);
  if (base !== undefined) el.append(s('line', { x1: 0, x2: w, y1: Y(base), y2: Y(base), class: 'viz-grid' }));
  let d = '', pen = false; values.forEach((x, i) => { if (!Number.isFinite(x)) { pen = false; return; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x).toFixed(1); pen = true; });
  el.append(s('path', { d, fill: 'none', style: `stroke:${color};stroke-width:1.5;stroke-linejoin:round` }));
  return el;
}
export const meter = (value, { color = 'var(--viz-1)', max = 100, label } = {}) => h('span.meter', { title: label, role: 'img', 'aria-label': label }, h('i', { style: { width: Number.isFinite(value) ? Math.max(2, Math.min(100, value / max * 100)) + '%' : '0', background: color } }));
