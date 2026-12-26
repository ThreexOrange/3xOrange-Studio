// A mind map of any outline: a tree that can be dragged, zoomed and folded. The headings are real
// buttons, so the keyboard reaches them; only the lines between them are drawn.
import { h, icon, iconButton, s } from '/app/ui.js';

const GAP = { x: 36, y: 5, branch: 13, step: 20 }, SLIM = 420, WIDE = 236, LINE = 17, PAD = [[14, 9], [11, 5], [7, 3]], FONT = ['600 14px', '600 12.5px', '400 12.5px'], HUES = 8;
const rank = level => Math.min(2, level);

// Where everything unfolded goes, with the root's middle at 0,0. `size(node, level)` answers { w, h };
// nothing in here touches the page. With `both`, the second half of the branches hangs on the left;
// with `down`, for a slim card, everything hangs below the root, one step in for every level.
export function arrange(root, { size, folded = () => false, both = false, down = false }) {
  const items = [], links = [], frame = () => ({ items, links, down, box: { x0: Math.min(...items.map(i => i.x)), x1: Math.max(...items.map(i => i.x + i.w)), y0: Math.min(...items.map(i => i.y)), y1: Math.max(...items.map(i => i.y + i.h)) } });
  if (down) {
    let y = 0; const put = (node, level, from, branch) => { const own = size(node, level), item = { node, level, x: level * GAP.step, y, ...own, dir: 1, branch }; items.push(item); if (from) links.push({ from, to: item }); y += own.h + (level ? 3 : 9); if (!level || !folded(node)) node.kids.forEach((k, i) => put(k, level + 1, item, level ? branch : i)); if (level === 1) y += 7; };
    put(root, 0, null, -1); return frame();
  }
  const stack = (list, gap) => list.reduce((t, k) => t + k.tall, 0) + gap * Math.max(0, list.length - 1);
  const grow = (node, level) => { const own = size(node, level), kids = level && folded(node) ? [] : node.kids.map(k => grow(k, level + 1)), gap = level ? GAP.y : GAP.branch; return { node, level, ...own, kids, gap, tall: Math.max(own.h, stack(kids, gap)) }; };
  const place = (t, x, mid, dir, branch) => {
    const item = { node: t.node, level: t.level, x: dir > 0 ? x : x - t.w, y: mid - t.h / 2, w: t.w, h: t.h, dir, branch }; items.push(item);
    hang(t.kids, t.gap, dir > 0 ? x + t.w + GAP.x : x - t.w - GAP.x, mid, dir, item, () => branch); return item;
  };
  const hang = (kids, gap, x, mid, dir, from, branch) => { let y = mid - stack(kids, gap) / 2; for (const k of kids) { links.push({ from, to: place(k, x, y + k.tall / 2, dir, branch(k)) }); y += k.tall + gap; } };
  const tree = grow(root, 0), half = stack(tree.kids, tree.gap) / 2, right = [], left = []; let sum = 0;
  for (const k of tree.kids) { (both && right.length && sum + k.tall / 2 > half ? left : right).push(k); sum += k.tall + tree.gap; }
  const top = { node: root, level: 0, x: -tree.w / 2, y: -tree.h / 2, w: tree.w, h: tree.h, dir: 1, branch: -1 }, at = k => tree.kids.indexOf(k); items.push(top);
  hang(right, tree.gap, tree.w / 2 + GAP.x, 0, 1, top, at); hang(left, tree.gap, -tree.w / 2 - GAP.x, 0, -1, { ...top, dir: -1 }, at);
  return frame();
}
const elbow = ({ from, to }) => { const x = from.x + 10, y = to.y + to.h / 2; return `M${x} ${from.y + from.h}V${y - 5}Q${x} ${y} ${x + 5} ${y}H${to.x}`; };
const curve = ({ from, to }) => { const x1 = to.dir > 0 ? from.x + from.w : from.x, x2 = to.dir > 0 ? to.x : to.x + to.w, y1 = from.y + from.h / 2, y2 = to.y + to.h / 2, m = (x1 + x2) / 2; return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`; };

/* on: { pick(node), fold(node), menu(event, node), tip(node), note(node) } */
export function createMap(on) {
  const lines = s('svg', { class: 'map-lines', 'aria-hidden': 'true' }), stage = h('div.map-stage', lines), el = h('div.map', stage, h('div.map-tools', iconButton('plus', '放大', () => zoom(1.25), { class: 'icon-btn small' }), iconButton('minus', '缩小', () => zoom(0.8), { class: 'icon-btn small' }), iconButton('max', '看全图', () => { fit(true); own = false; }, { class: 'icon-btn small' })));
  const pen = document.createElement('canvas').getContext('2d'), known = new Map(), view = { x: 0, y: 0, k: 1 };
  let plan = null, last = null, own = false, swallow = false, seen = 0;
  const wide = (text, level) => { const key = level + text; if (!known.has(key)) { pen.font = FONT[level] + ' ' + getComputedStyle(el).fontFamily; known.set(key, pen.measureText(text).width); } return known.get(key); };
  const size = (node, level) => { const r = rank(level), [px, py] = PAD[r], text = wide(node.title || '没有标题', r), extra = on.note(node) ? wide(on.note(node), 2) + 8 : 0, w = Math.min(WIDE, Math.ceil(text) + 1), rows = Math.min(3, Math.ceil(text / (WIDE - 10))); return { w: w + extra + px * 2 + (r === 1 ? 2 : 0), h: rows * LINE + py * 2 + (r === 1 ? 2 : 0) }; };
  const paint = () => { stage.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };

  // Everything at once if that can still be read; otherwise the root, or the heading last used.
  function fit(all = false) {
    const W = el.clientWidth, H = el.clientHeight; if (!plan || !W || !H) return; const b = plan.box, w = b.x1 - b.x0, tall = b.y1 - b.y0, k = Math.min(1.4, (W - 60) / w, (H - 40) / tall);
    if (plan.down && !all) { const at = plan.items.find(i => i.node.id === last.at); view.k = Math.max(0.7, Math.min(1, (W - 18) / w)); view.x = 9; view.y = at ? Math.max(Math.min(9, H - 9 - tall * view.k), Math.min(9, H / 2 - at.y * view.k)) : 9; }
    else if (all || k >= 0.62) { view.k = Math.max(0.12, k); view.x = (W - (b.x0 + b.x1) * view.k) / 2; view.y = (H - (b.y0 + b.y1) * view.k) / 2; }
    else { const at = plan.items.find(i => i.node.id === last.at), k = view.k = 0.85; if (at) { view.x = W / 2 - (at.x + at.w / 2) * k; view.y = H / 2 - (at.y + at.h / 2) * k; } else { view.x = b.x0 < -200 ? W / 2 : 14 - b.x0 * k; view.y = H / 2; } }
    paint();
  }
  function zoom(by, x = el.clientWidth / 2, y = el.clientHeight / 2) { const k = Math.max(0.12, Math.min(2.4, view.k * by)), f = k / view.k; view.x = x - (x - view.x) * f; view.y = y - (y - view.y) * f; view.k = k; own = true; paint(); }

  function draw(next, { hold } = {}) {
    const before = hold && plan?.items.find(i => i.node.id === hold), focus = document.activeElement?.closest?.('.map-node')?.dataset.id; last = next;
    plan = arrange({ id: '', title: next.name, kids: next.nodes }, { size, folded: next.folded, both: el.clientWidth >= 860 && next.nodes.length > 3, down: el.clientWidth < SLIM });
    lines.replaceChildren(...plan.links.map(l => s('path', { d: (plan.down ? elbow : curve)(l), style: l.to.branch < HUES && !(plan.down && l.to.level === 1) ? `stroke:var(--viz-${l.to.branch + 1})` : null })));
    stage.replaceChildren(lines, ...plan.items.map(i => {
      const n = i.node, place = { left: i.x + 'px', top: i.y + 'px', width: i.w + 'px', height: i.h + 'px' }; if (!i.level) return h('div.map-root', { style: place }, h('span', n.title));
      const shut = n.kids.length && next.folded(n), note = on.note(n);
      return h('div.map-node', { className: `map-node level-${rank(i.level)}${n.id === next.at ? ' is-at' : ''}${i.dir < 0 ? ' is-left' : ''}`, data: { id: n.id }, style: place }, h('button.map-title', { type: 'button', title: on.tip(n), onclick: () => on.pick(n), oncontextmenu: e => on.menu(e, n) }, h('span', n.title || '没有标题'), note && h('small', note)),
        n.kids.length ? h('button.map-knob', { type: 'button', className: 'map-knob' + (shut ? ' is-shut' : ''), 'aria-expanded': String(!shut), 'aria-label': (shut ? '展开 ' : '收起 ') + n.title, title: shut ? `展开下面 ${n.kids.length} 条` : '收起', onclick: () => on.fold(n) }, shut ? n.kids.length : icon('minus', 10)) : null);
    }));
    const after = before && plan.items.find(i => i.node.id === hold);
    if (after) { view.x += (before.x - after.x) * view.k; view.y += (before.y - after.y) * view.k; own = true; paint(); } else if (own) paint(); else fit();
    if (focus) stage.querySelector(`[data-id="${focus}"] .map-title`)?.focus({ preventScroll: true });
  }

  el.addEventListener('wheel', e => { e.preventDefault(); if (plan?.down && !e.ctrlKey) { const least = Math.min(9, el.clientHeight - 9 - plan.box.y1 * view.k); view.y = Math.max(least, Math.min(9, view.y - e.deltaY * (e.deltaMode ? 24 : 1))); own = true; paint(); return; } const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0014)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  el.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('.map-tools')) return; const from = { x: e.clientX - view.x, y: e.clientY - view.y, px: e.clientX, py: e.clientY }; let on = false;
    const move = e => { if (!on && Math.hypot(e.clientX - from.px, e.clientY - from.py) < 4) return; on = own = true; el.classList.add('is-held'); view.x = e.clientX - from.x; view.y = e.clientY - from.y; paint(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); el.classList.remove('is-held'); if (on) { swallow = true; setTimeout(() => { swallow = false; }, 0); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  el.addEventListener('click', e => { if (swallow) { e.preventDefault(); e.stopPropagation(); } }, true);
  // A heading reached with the Tab key comes into view.
  stage.addEventListener('focusin', e => { const id = e.target.closest('.map-node')?.dataset.id, i = e.target.matches(':focus-visible') && plan.items.find(x => x.node.id === id); el.scrollTo(0, 0); if (!i) return; const l = view.x + i.x * view.k, t = view.y + i.y * view.k, r = l + i.w * view.k, b = t + i.h * view.k; view.x += l < 8 ? 8 - l : r > el.clientWidth - 8 ? el.clientWidth - 8 - r : 0; view.y += t < 8 ? 8 - t : b > el.clientHeight - 8 ? el.clientHeight - 8 - b : 0; paint(); });
  const watch = new ResizeObserver(() => { const w = el.clientWidth; if (!last || !w || w === seen && own) return; const kind = x => x < SLIM ? 0 : x < 860 ? 1 : 2, turn = seen && kind(seen) !== kind(w); if (Math.abs(w - seen) > seen * 0.15) own = false; seen = w; if (turn) { own = false; draw(last); } else if (!own) fit(); }); watch.observe(el);
  return { el, draw, fit, destroy: () => watch.disconnect() };
}
