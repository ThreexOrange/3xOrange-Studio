// What the strategies said on this chart, and what became of it. These marks have a life of their
// own: a signal waits for its answer, then turns into a hit or a false alarm; a move nobody
// announced appears on the day it could be known. So they are drawn by a primitive of their own.
const FONT = '11px ';
const LOOK = {
  wait: ['solid', '--chart-accent', '触发'], hit: ['solid', '--chart-up', '命中'], false: ['hollow', '--chart-down', '误报'],
  cured: ['cross', '--chart-down', '误报'], miss: ['diamond', '--viz-1', '漏报'], old: ['cross', '--chart-muted', '误报']
};
export const lookOf = m => m.kind === 'false' && m.cured ? 'cured' : m.kind;

/* tools: { chart, series, stage, bars(), timeOf(day), text(mark, strategy) -> short label, tell(mark, strategy) -> { title, lines } } */
export function createMarks({ chart, series, stage, bars, timeOf, text, tell, font, room = () => 0 }) {
  let list = [], hits = [], places = [], over = null, update = null, colors = {}, showTrades = true;
  const tip = document.createElement('div'); tip.className = 'chart-mark-tip'; tip.hidden = true; stage.append(tip);
  // The bar that holds a day: the day itself, its week, its month, or the last bar of its session.
  const indexOf = time => { const all = bars(), end = time + 86399; let lo = 0, hi = all.length - 1; if (hi < 0 || all[0].time > end) return -1; while (lo < hi) { const mid = lo + hi + 1 >> 1; if (all[mid].time <= end) lo = mid; else hi = mid - 1; } return lo; };
  const x = i => chart.timeScale().logicalToCoordinate(i), y = p => series.priceToCoordinate(p);

  function shape(g, kind, px, py, r, down) {
    const k = down ? -1 : 1; g.beginPath();
    if (kind === 'diamond') { g.moveTo(px, py - r); g.lineTo(px + r, py); g.lineTo(px, py + r); g.lineTo(px - r, py); g.closePath(); }
    else if (kind === 'cross') { const c = r * 0.78; g.moveTo(px - c, py - c); g.lineTo(px + c, py + c); g.moveTo(px + c, py - c); g.lineTo(px - c, py + c); }
    else { g.moveTo(px, py - r * k); g.lineTo(px + r, py + r * 0.8 * k); g.lineTo(px - r, py + r * 0.8 * k); g.closePath(); }
  }
  function draw(target) {
    target.useMediaCoordinateSpace(({ context: g, mediaSize: { width, height } }) => {
      hits = []; places = []; const all = bars(); if (!all.length) return;
      const range = chart.timeScale().getVisibleLogicalRange(); if (!range) return;
      const gap = chart.timeScale().options().barSpacing, rows = new Map(), ends = [], r = Math.max(3.5, Math.min(6, gap * 0.55 + 1.5));
      g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT + font;
      for (const s of list) {
        if (showTrades) for (const t of s.trades) {
          const a = indexOf(timeOf(t.entryDay)), b = t.exitDay === null ? all.length - 1 : indexOf(timeOf(t.exitDay)); if (a < 0 || b < range.from || a > range.to) continue;
          const y1 = y(t.entry), y2 = y(t.exit ?? all[b].close); if (y1 === null || y2 === null) continue;
          g.strokeStyle = t.exitDay === null ? colors.accent : t.gain > 0 ? colors.up : colors.down; g.lineWidth = 1.25; g.globalAlpha = over && over.trade !== t ? 0.35 : 0.9; g.setLineDash([2, 3]);
          g.beginPath(); g.moveTo(x(a), y1); g.lineTo(x(b), y2); g.stroke(); g.setLineDash([]); g.fillStyle = g.strokeStyle;
          for (const [i, py] of t.exitDay === null ? [[a, y1]] : [[a, y1], [b, y2]]) { g.beginPath(); g.arc(x(i), py, 2.2, 0, 7); g.fill(); }
          g.globalAlpha = 1;
        }
      }
      if (over) reachLines(g, over, width);
      // Triggers first, so that everything else stacks below them.
      const flat = list.flatMap(s => s.marks.map(m => ({ s, m }))).filter(({ m }) => { m.i = indexOf(timeOf(m.day)); return m.i >= range.from - 2 && m.i <= range.to + 2; }).sort((a, b) => a.m.i - b.m.i || (a.m.kind === 'miss') - (b.m.kind === 'miss'));
      for (const { s, m } of flat) {
        const down = m.side === -1, bar = all[m.i], edge = y(down ? bar.high : bar.low), px = x(m.i); if (edge === null || px === null) continue; const base = edge + (down ? -1 : 1) * room(m.i, down);
        const key = m.i + (down ? 'u' : 'd'), level = rows.get(key) || 0; rows.set(key, level + 1);
        const wordy = gap > 2.2, step = wordy ? r * 2 + 15 : r * 2 + 4, py = Math.max(r + 2, Math.min(height - r - 2, base + (down ? -1 : 1) * (r + 6 + level * step))), look = lookOf(m), [form, color] = LOOK[look], hot = over?.m === m;
        g.strokeStyle = g.fillStyle = colors[color]; g.lineWidth = form === 'cross' ? 1.9 : 1.6;
        shape(g, form, px, py, hot ? r + 1.5 : r, down);
        if (form === 'solid') g.fill(); else { if (form !== 'cross') { g.save(); g.fillStyle = colors.surface; g.fill(); g.restore(); } g.stroke(); }
        hits.push({ x: px, y: py, r: r + 5, m, s }); places.push({ l: px - r, r: px + r, t: py - r, b: py + r });
        if (!wordy) continue;
        const label = text(m, s), w = g.measureText(label).width + 6, row = (down ? 'u' : 'd') + level, ly = py + (down ? -1 : 1) * (r + 7);
        if (ly < 6 || ly > height - 6 || (ends[row] ?? -1e9) > px - w / 2) continue;                   // no room: the shape alone has to do
        ends[row] = px + w / 2; g.fillStyle = colors.text; g.globalAlpha = 0.86; g.fillText(label, px, ly); g.globalAlpha = 1; places.push({ l: px - w / 2, r: px + w / 2, t: ly - 6, b: ly + 6 });
      }
    });
  }
  // While the pointer rests on a mark: from where to where the question ran, and what was asked for.
  function reachLines(g, { m, s, trade }, width) {
    const all = bars(), a = m.i, b = m.known === null || m.known === undefined ? all.length - 1 : indexOf(timeOf(m.known)); if (!(a >= 0)) return;
    const from = x(a), to = Math.min(width, x(b)), goal = s.legend?.own ? null : s.goal?.times, start = m.kind === 'miss' ? all[a].close : trade?.entry ?? all[Math.min(all.length - 1, a + 1)].open, line = (price, color, name) => { const py = y(price); if (py === null) return; g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.moveTo(from, py); g.lineTo(to, py); g.stroke(); g.textAlign = 'left'; g.fillStyle = color; g.fillText(name, Math.min(to + 4, width - 60), py); g.textAlign = 'center'; };
    g.save(); g.setLineDash([5, 4]); line(start, colors.text, m.kind === 'miss' ? m.side === -1 ? '高点' : '低点' : m.side === -1 ? '卖空' : '买入'); if (s.legend?.own && trade?.target) line(trade.target, colors.up, '止盈'); if (goal) line(start * goal, colors.up, goal + ' 倍'); if (trade?.stop) line(trade.stop, colors.down, '止损'); g.restore();
  }

  const view = { draw }, views = [{ zOrder: () => 'top', renderer: () => view }];
  const primitive = { attached: a => { update = a.requestUpdate; }, detached: () => { update = null; }, paneViews: () => views, hitTest: (px, py) => near(px, py) && { externalId: 'mark', cursorStyle: 'pointer', zOrder: 'top' } };
  series.attachPrimitive(primitive);
  const near = (px, py) => { let best = null, d = 1e9; for (const h of hits) { const q = Math.hypot(h.x - px, h.y - py); if (q <= h.r && q < d) { d = q; best = h; } } return best; };
  function hover(p) {
    const hit = p ? near(p.x, p.y) : null; if (hit?.m === over?.m) return;
    over = hit && { ...hit, trade: hit.s.trades.find(t => t.entryDay > hit.m.day && t.entryDay <= hit.m.day + 6 && hit.m.kind !== 'miss' && hit.m.kind !== 'old') }; update?.(); tip.hidden = !hit; if (!hit) return;
    const { title, lines } = tell(hit.m, hit.s, over.trade), b = document.createElement('b'); b.textContent = title; tip.replaceChildren(b, ...lines.filter(Boolean).map(t => { const el = document.createElement('span'); el.textContent = t; return el; }));
    const box = stage.getBoundingClientRect(), pane = chart.panes()[0].getHTMLElement().getBoundingClientRect(), left = pane.left - box.left + chart.priceScale('left').width() + hit.x, top = pane.top - box.top + hit.y;
    tip.style.left = Math.max(4, Math.min(box.width - tip.offsetWidth - 4, left + 16 + tip.offsetWidth > box.width - 60 ? left - tip.offsetWidth - 14 : left + 14)) + 'px'; tip.style.top = Math.max(4, Math.min(box.height - tip.offsetHeight - 4, top - tip.offsetHeight / 2)) + 'px';
  }
  chart.subscribeCrosshairMove(p => hover(p?.point && p.paneIndex !== undefined && p.paneIndex !== 0 ? null : p?.point));

  const self = {
    set(next) { list = next; hover(null); update?.(); },
    taken: () => places,
    trades(on) { showTrades = on; update?.(); },
    recolor() { const css = getComputedStyle(document.documentElement), get = n => css.getPropertyValue(n).trim() || '#888'; colors = { surface: get('--chart-surface'), text: get('--chart-text'), up: get('--chart-up'), down: get('--chart-down'), accent: get('--chart-accent') }; for (const [, name] of Object.values(LOOK)) colors[name] = get(name); update?.(); },
    destroy() { tip.remove(); }
  };
  self.recolor();
  return self;
}
