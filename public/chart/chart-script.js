// Draws what an indicator or strategy written in the studio wants to see: lines, bands, zones, marks, bubbles,
// a small table and a pane of its own. The numbers come from the service; nothing is worked out here.
const FONT = '11px ', LINE = 15;
const ink = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 165 ? '#14181c' : '#ffffff'; };
// Bubbles that would sit on top of each other are moved apart, keeping their order.
export function apart(rows, gap = 2) {
  const list = [...rows].sort((a, b) => a.y - b.y); for (let turn = 0; turn < 12; turn++) { let moved = false; for (let i = 1; i < list.length; i++) { const over = list[i - 1].y + list[i - 1].h / 2 + gap - (list[i].y - list[i].h / 2); if (over > 0.01) { list[i - 1].y -= over / 2; list[i].y += over / 2; moved = true; } } if (!moved) break; }
  return rows;
}

/* tools: { chart, series, stage, bars(), side(), priceOnly(), above() -> px already taken at the top right, font } */
export function createScripts({ chart, series, stage, bars, side, priceOnly, above, font }) {
  const LWC = window.LightweightCharts, plots = new Map(), taken = new Map(); let list = [], hits = [], boxes = [], over = null, update = null, panes = null, text = '#ccc';
  const tip = Object.assign(document.createElement('div'), { className: 'chart-mark-tip', hidden: true }), tables = Object.assign(document.createElement('div'), { className: 'chart-script-panels', hidden: true }); stage.append(tip, tables);
  const x = i => chart.timeScale().logicalToCoordinate(i), y = p => series.priceToCoordinate(p);

  // Where bar 0 of a drawing stands on the chart. While a newer day is still loading the two do not
  // fit together; then nothing is drawn rather than something in the wrong place.
  function place(d) { const all = bars(), end = d.times?.at(-1); if (!all.length || end === undefined) return null; let k = all.length - 1; while (k >= 0 && all[k].time > end) k--; return k >= 0 && all[k].time === end ? k - (d.times.length - 1) : null; }

  // ---------- behind the candles ----------
  const back = { draw: target => target.useMediaCoordinateSpace(({ context: g, mediaSize: { width } }) => {
    const range = chart.timeScale().getVisibleLogicalRange(); if (!range) return;
    for (const { d, base } of list) {
      if (base === null) continue;
      for (const f of d.fills || []) {
        const a = d.plots[f.a].values, b = d.plots[f.b].values, from = Math.max(0, Math.floor(range.from) - base - 1), to = Math.min(a.length - 1, Math.ceil(range.to) - base + 1); g.fillStyle = f.color;
        for (let i = from; i <= to; i++) { if (a[i] === null || b[i] === null) continue; const s = i; while (i < to && a[i + 1] !== null && b[i + 1] !== null) i++; if (i === s) continue; g.beginPath(); for (let k = s; k <= i; k++) { const px = x(base + k), py = y(a[k]); k === s ? g.moveTo(px, py) : g.lineTo(px, py); } for (let k = i; k >= s; k--) g.lineTo(x(base + k), y(b[k])); g.closePath(); g.fill(); }
      }
      for (const b of d.boxes || []) { const l = Math.max(-2, x(base + b.i1)), r = Math.min(width + 2, x(base + b.i2)), t = y(b.top), u = y(b.bottom); if (r > l && t !== null && u !== null) { g.fillStyle = b.color; g.fillRect(l, Math.min(t, u), r - l, Math.max(1, Math.abs(u - t))); } }
    }
  }) };

  // ---------- in front ----------
  const rounded = (g, l, t, w, h, r) => { g.beginPath(); g.roundRect(l, t, w, h, r); };
  const front = { draw: target => target.useMediaCoordinateSpace(({ context: g, mediaSize: { width, height } }) => {
    hits = []; boxes = []; taken.clear(); const all = bars(), range = chart.timeScale().getVisibleLogicalRange(); if (!all.length || !range) return;
    const gap = chart.timeScale().options().barSpacing, flip = series.priceScale().options().invertScale ? -1 : 1, ends = []; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = FONT + font;
    for (const { d, base } of list) {
      if (base === null) continue; const seen = i => base + i >= range.from - 2 && base + i <= range.to + 2;
      for (const q of d.lines || []) { if (base + q.i2 < range.from || base + q.i1 > range.to) continue; const a = y(q.p1), b = y(q.p2); if (a === null || b === null) continue; g.strokeStyle = q.color; g.lineWidth = q.width; g.setLineDash(q.style === 'dashed' ? [6, 4] : q.style === 'dotted' ? [2, 3] : []); g.beginPath(); g.moveTo(x(base + q.i1), a); g.lineTo(x(base + q.i2), b); g.stroke(); }
      g.setLineDash([]);
      for (const p of d.plots || []) if (p.style === 'cross' && !p.pane) { g.strokeStyle = p.color || text; g.lineWidth = 2; const r = 2 + p.width; for (let i = Math.max(0, Math.floor(range.from) - base); i < p.values.length && base + i <= range.to + 1; i++) { if (p.values[i] === null) continue; const px = x(base + i), py = y(p.values[i]); g.beginPath(); g.moveTo(px - r, py); g.lineTo(px + r, py); g.moveTo(px, py - r); g.lineTo(px, py + r); g.stroke(); } }
      // Marks stand at the candle, one below the other when there are several.
      g.textAlign = 'center';
      for (const m of d.marks || []) {
        if (!seen(m.i)) continue; const bar = all[base + m.i]; if (!bar) continue; const down = m.side === 'above', way = (down ? -1 : 1) * flip, edge = y(down ? bar.high : bar.low), px = x(base + m.i); if (edge === null) continue;
        const key = base + m.i + (down ? 'u' : 'd'), used = taken.get(key) || 0, w = g.measureText(m.text).width + 10, wordy = gap > 1.4;
        if (m.shape === 'circle') { const r = Math.max(2, Math.min(4, gap * 0.45)), py = edge + way * (used + 5 + r), row = 'c' + key.slice(-1) + Math.round(used); g.fillStyle = m.color; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); let h = r * 2 + 5; if (wordy && (ends[row] ?? -1e9) < px - w / 2 + 4) { ends[row] = px + w / 2 - 4; g.fillStyle = text; g.fillText(m.text, px, py + way * (r + 7)); h += 12; } const far = edge + way * (used + h); boxes.push({ l: px - (h > 13 ? w / 2 - 4 : r), r: px + (h > 13 ? w / 2 - 4 : r), t: Math.min(edge, far), b: Math.max(edge, far) }); taken.set(key, used + h); continue; }
        const tall = wordy ? 17 : 0, row = 'l' + key.slice(-1) + Math.round(used), full = wordy && (ends[row] ?? -1e9) < px - w / 2, near = edge + way * (used + 4); g.fillStyle = m.color;
        g.beginPath(); g.moveTo(px, near); g.lineTo(px + 4.5, near + way * 6); g.lineTo(px - 4.5, near + way * 6); g.closePath(); g.fill();
        if (full) { ends[row] = px + w / 2; rounded(g, px - w / 2, way > 0 ? near + 5 : near - 5 - tall, w, tall, 3); g.fill(); g.fillStyle = m.textColor || ink(m.color); g.fillText(m.text, px, near + way * (5 + tall / 2) + 0.5); }
        const h = used + 10 + (full ? tall : 0), far = edge + way * h; boxes.push({ l: px - (full ? w / 2 : 5), r: px + (full ? w / 2 : 5), t: Math.min(edge, far), b: Math.max(edge, far) }); taken.set(key, h);
      }
    }
    // Bubbles on the right side of a bar never cover a candle.
    const right = bubbles(g, range, true);
    const groups = new Map(); for (const o of right) { const k = Math.round(o.px); if (groups.has(k)) groups.get(k).push(o); else groups.set(k, [o]); }
    const room = tables.hidden ? null : width - tables.offsetWidth - 14, near = [];
    for (const rows of groups.values()) for (const o of apart(rows)) { const left = o.px + gap / 2 + 8, top = Math.max(1, Math.min(height - o.h - 1, o.y - o.h / 2)); if (left > width) continue; if (room !== null && left + o.w > room) near.push([top, top + o.h]); rounded(g, left, top, o.w, o.h, 3); g.moveTo(left - 5, Math.max(-5, Math.min(height + 5, o.at))); g.lineTo(left + 1, top + 5); g.lineTo(left + 1, top + o.h - 5); g.closePath(); write(g, o, left, top); }
    // The table makes way for the bubbles: down to the other corner, or folded to its title.
    if (room !== null) {
      const fits = (h, down) => { const a = down ? height - h - 12 : tableTop - 4, b = a + h + 12; return a >= 0 && b <= height && near.every(([t, f]) => f < a || t > b); };
      const [fold, down] = [[false, false], [false, true], [true, false], [true, true]].find(([f, d]) => fits(f ? HEAD * tables.childElementCount : full, d)) || [true, false];
      if (down !== low || fold !== folded) { low = down; folded = fold; queueMicrotask(corner); }
    }
  }) };
  function bubbles(g, range, atRight) {
    const out = []; g.font = FONT + font; for (const { d, base } of list) if (base !== null) for (const q of d.labels || []) { if ((q.side === 'right') !== atRight || base + q.i < range.from - 2 || base + q.i > range.to + 2) continue; const py = y(q.price); if (py === null) continue; const rows = q.text.split('\n'), w = Math.max(...rows.map(r => g.measureText(r).width)) + 12; out.push({ q, rows, w, h: rows.length * LINE + 4, y: py, at: py, px: x(base + q.i) }); }
    return out;
  }
  // See-through bubbles take the colour of ordinary text; on a light ground white would vanish.
  const write = (g, o, left, top) => { g.fillStyle = o.q.color; g.fill(); g.fillStyle = o.q.textColor || (parseInt(o.q.color.slice(7) || 'ff', 16) < 140 ? text : ink(o.q.color)); g.textAlign = 'left'; g.textBaseline = 'middle'; o.rows.forEach((r, k) => g.fillText(r, left + 6, top + 2 + LINE * (k + 0.5) + 0.5)); if (o.q.tip) hits.push({ l: left, t: top, r: left + o.w, b: top + o.h, tip: o.q.tip }); };
  // The others look for a free place away from their bar, newer ones first; what finds none is left out.
  let others = () => [];
  const notes = { draw: target => target.useMediaCoordinateSpace(({ context: g, mediaSize: { height } }) => {
    const range = chart.timeScale().getVisibleLogicalRange(), gap = chart.timeScale().options().barSpacing; if (!range || gap < 2.5) return;
    const flip = series.priceScale().options().invertScale ? -1 : 1, rects = [...boxes, ...others()];
    for (const o of bubbles(g, range, false).reverse()) {
      const way = (o.q.side === 'above' ? -1 : 1) * flip, left = o.px - o.w / 2; let top = way > 0 ? o.at + 6 : o.at - 6 - o.h, free = false;
      for (let turn = 0; turn < 8 && !free; turn++) { const hit = rects.find(r => left < r.r && left + o.w > r.l && top < r.b && top + o.h > r.t); if (!hit) free = true; else top = way > 0 ? hit.b + 3 : hit.t - o.h - 3; }
      if (!free || Math.abs(top - o.at) > 150 + o.h || top + o.h < 0 || top > height) continue; rects.push({ l: left, t: top, r: left + o.w, b: top + o.h }); rounded(g, left, top, o.w, o.h, 3);
      if (Math.abs(way > 0 ? top - o.at : top + o.h - o.at) < 12) { g.moveTo(o.px, o.at); g.lineTo(o.px + 5, way > 0 ? top : top + o.h); g.lineTo(o.px - 5, way > 0 ? top : top + o.h); g.closePath(); } write(g, o, left, top);
    }
  }) };
  const views = [{ zOrder: () => 'bottom', renderer: () => back }, { zOrder: () => 'top', renderer: () => front }];
  series.attachPrimitive({ attached: a => { update = a.requestUpdate; }, detached: () => { update = null; }, paneViews: () => views });

  // ---------- lines, and panes of their own ----------
  // A line stays while a replay goes on; only its numbers change.
  const drop = keys => { for (const k of keys) { const p = plots.get(k); if (p) { plots.delete(k); try { chart.removeSeries(p.line); } catch {} } } };
  function lines() {
    const want = new Map(); for (const { id, d } of list) (d.plots || []).forEach((p, k) => { if (p.style !== 'cross' || p.pane) want.set([id, k, p.name, p.color, p.width, p.style, p.pane, p.unit].join('|'), { id, k, p, d }); });
    drop([...plots.keys()].filter(k => !want.has(k))); const own = new Map(); for (const { id, pane, line } of plots.values()) if (pane) own.set(id, line);
    let n = 0; for (const [key, { id, p, d }] of want) {
      n++; let mine = plots.get(key);
      if (!mine) {
        const look = { color: p.color || getComputedStyle(document.documentElement).getPropertyValue(`--viz-${(n - 1) % 8 + 1}`).trim(), lineWidth: p.width, priceScaleId: side(), priceLineVisible: false, crosshairMarkerVisible: false, lastValueVisible: p.pane }, form = p.unit === '%' ? { type: 'custom', minMove: 0.01, formatter: v => v.toFixed(2) + '%' } : p.unit ? { type: 'custom', minMove: 0.01, formatter: v => v.toFixed(2) + ' ' + p.unit } : { type: 'price', precision: 2, minMove: 0.01 };
        const at = p.pane ? own.get(id)?.getPane().paneIndex() ?? chart.panes().length : 0, line = chart.addSeries(p.style === 'columns' ? LWC.HistogramSeries : LWC.LineSeries, p.pane ? { ...look, priceFormat: form } : { ...look, autoscaleInfoProvider: original => priceOnly() ? null : original() }, at);
        if (p.pane && !own.has(id)) { own.set(id, line); line.getPane().setStretchFactor(130); line.priceScale().applyOptions({ scaleMargins: { top: 0.23, bottom: 0.1 } }); }
        plots.set(key, mine = { id, pane: p.pane, line, name: p.name, unit: p.unit });
      }
      const data = []; p.values.forEach((v, i) => { if (v !== null) data.push({ time: d.times[i], value: v }); }); const known = bars()[0]?.time ?? 0;  mine.line.setData(data.filter(q => q.time >= known)); mine.last = data.at(-1)?.value ?? null;
    }
    heads();
  }
  // The name and the value of what a pane shows.
  let marks = [];
  function heads(at) {
    const groups = new Map(); for (const p of plots.values()) if (p.pane) { if (!groups.has(p.id)) groups.set(p.id, []); const v = at?.seriesData?.get(p.line)?.value ?? p.last; groups.get(p.id).push(`${p.name} ${v === null || v === undefined ? '—' : v.toFixed(2)}${p.unit === '%' ? '%' : p.unit ? ' ' + p.unit : ''}`); }
    const now = [...groups].map(([id, words]) => ({ id, pane: [...plots.values()].find(p => p.id === id && p.pane).line.getPane(), text: words.join('   ') }));
    if (now.length !== marks.length || now.some((n, i) => n.pane !== marks[i].pane)) { for (const m of marks) try { m.water.detach(); } catch {} marks = now.map(n => ({ ...n, water: LWC.createTextWatermark(n.pane, {}) })); }
    now.forEach((n, i) => marks[i].water.applyOptions({ horzAlign: 'left', vertAlign: 'top', lines: [{ text: n.text, color: text, fontSize: 11, fontFamily: font, lineHeight: 26 }] }));
  }
  chart.subscribeCrosshairMove(p => { if (marks.length) heads(p); hover(p?.point && (p.paneIndex ?? 0) === 0 ? p.point : null); });

  function hover(p) {
    const hit = p && hits.find(h => p.x >= h.l && p.x <= h.r && p.y >= h.t && p.y <= h.b); if (hit?.tip === over?.tip) return; over = hit || null; tip.hidden = !hit; if (!hit) return;
    const [head, ...more] = hit.tip.split('\n'), b = document.createElement('b'); b.textContent = head; tip.replaceChildren(b, ...more.map(t => Object.assign(document.createElement('span'), { textContent: t })));
    const box = stage.getBoundingClientRect(), pane = chart.panes()[0].getHTMLElement().getBoundingClientRect(), left = pane.left - box.left + chart.priceScale('left').width(); tip.style.left = Math.max(4, Math.min(box.width - tip.offsetWidth - 4, left + hit.l)) + 'px'; const low = pane.top - box.top + hit.b + 6; tip.style.top = (low + tip.offsetHeight > box.height ? Math.max(4, pane.top - box.top + hit.t - tip.offsetHeight - 6) : low) + 'px';
  }
  const HEAD = 24; let low = false, folded = false, full = 0, tableTop = 8;
  function corner() { tables.classList.toggle('is-folded', folded); const pane = chart.panes()[0]?.getHTMLElement()?.getBoundingClientRect(), box = stage.getBoundingClientRect(); tableTop = 8 + above(); if (pane) tables.style.top = (low ? pane.bottom - box.top - tables.offsetHeight - 8 : pane.top - box.top + tableTop) + 'px'; tables.style.right = chart.priceScale('right').width() + 8 + 'px'; }
  function table() {
    const all = list.filter(({ d }) => d.panel), el = (tag, cls, words) => Object.assign(document.createElement(tag), { className: cls, textContent: words ?? '' });
    tables.hidden = !all.length;
    tables.replaceChildren(...all.map(({ d: { panel } }) => { const box = el('div', 'chart-script-panel'), head = el('div', 'is-head'); head.append(el('b', '', panel.title), el('span', '', panel.note)); box.append(head, ...panel.rows.map(([k, v, c]) => { const row = el('div', ''), value = el('b', '', v); if (c) value.style.setProperty('--key', c); row.append(el('span', '', k), value); return row; })); return box; })); tables.classList.remove('is-folded'); full = tables.offsetHeight; corner();
  }
  const self = {
    // [{ id, drawing }]: what is to be seen, oldest first.
    set(next) { list = next.map(({ id, drawing }) => ({ id, d: drawing, base: place(drawing) })); lines(); table(); hover(null); update?.(); },
    // How far marks already reach out from a candle, so that others can stand below them.
    room: (i, down) => taken.get(i + (down ? 'u' : 'd')) || 0,
    // The indicators count their panes from the top. While they are being rebuilt ours step aside.
    aside() { drop([...plots].filter(([, p]) => p.pane).map(([k]) => k)); }, again() { if (list.length) lines(); },
    axis() { for (const { line } of plots.values()) line.applyOptions({ priceScaleId: side() }); },
    recolor() { const get = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); text = get('--chart-text') || text; if (marks.length) heads(); update?.(); },
    // Drawn last, once everything else on the candles has found its place. `rects` are the places taken.
    notesAfter(rects) { others = rects; series.attachPrimitive({ paneViews: () => [{ zOrder: () => 'top', renderer: () => notes }] }); },
    refresh: () => update?.(), destroy() { tip.remove(); tables.remove(); }
  };
  self.recolor();
  return self;
}
