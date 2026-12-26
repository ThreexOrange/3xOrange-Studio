// The board: cards that together always fill the window, never more and never less. Geometry
// lives in layout.js; this file turns pointer and keyboard gestures into trees and paints them.
import { h, icon, iconButton, menu } from './ui.js';
import { add, clean, dropAt, ids, measure, neighbour, put, remove, rename, rim, slide, swap } from './layout.js';
import { CHANNELS } from './state.js';

const PAD = 6, START = 5, NARROW = 600, MIN = { w: 200, h: 120 }, WANT = { w: 400, h: 300 };
const SAYS = { swap: '互换', left: '放左边', right: '放右边', top: '放上面', bottom: '放下面', stay: '放回原处' };
const px = r => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });

/* hooks: { definition(type), mount(id, body, slot), unmount(id), relink(id, before), changed(), menuFor(id), enter(id), popout(id), crowded() } */
export function createBoard(host, hooks) {
  const hint = h('div.drop-hint', { hidden: true }, h('span')), blank = h('div.board-empty', { hidden: true }), strip = h('nav.board-strip', { hidden: true, 'aria-label': '模块' });
  host.append(hint, blank, strip);
  const nodes = new Map(), bars = [], past = [], future = [];
  let space = null, cards = new Map(), gesture = null, front = null, calm = 0;

  const least = id => hooks.definition(space.modules[id]?.type).min || MIN;
  const single = () => host.clientWidth < NARROW && ids(space.tree).length > 1;
  const box = () => ({ x: PAD, y: 0, w: host.clientWidth - PAD * 2, h: host.clientHeight - PAD - (single() ? 38 : 0) });

  function paint({ animate = false } = {}) {
    if (!space) return;
    clearTimeout(calm); host.classList.toggle('animate', animate); if (animate) calm = setTimeout(() => host.classList.remove('animate'), 220);
    const one = single(), m = measure(space.tree, box(), least); cards = m.cards;
    blank.hidden = !!space.tree; strip.hidden = !one;
    if (one) {
      if (!cards.has(front)) front = [...cards.keys()][0];
      strip.replaceChildren(...[...cards.keys()].map(id => h('button', { type: 'button', 'aria-pressed': String(id === front), onclick: () => { front = id; paint(); } }, titleOf(id))));
      m.bars.length = 0;
    }
    for (const [id, r] of cards) { const node = nodes.get(id); if (!node) continue; node.hidden = one && id !== front; Object.assign(node.style, px(one ? box() : r)); }
    m.bars.forEach((b, i) => { bars[i] ||= splitter(); bars[i].bar = b; bars[i].el.className = 'splitter ' + b.dir; bars[i].el.setAttribute('aria-orientation', b.dir === 'row' ? 'vertical' : 'horizontal'); Object.assign(bars[i].el.style, px(b)); });
    for (const b of bars.splice(m.bars.length)) b.el.remove();
  }
  const snapshot = () => JSON.stringify({ tree: space.tree, modules: space.modules });
  const mark = before => { past.push(before); if (past.length > 80) past.shift(); future.length = 0; };
  function commit(tree, { animate = true, before = snapshot() } = {}) { if (JSON.stringify(tree) === JSON.stringify(space.tree) && before === snapshot()) return paint({ animate }); mark(before); space.tree = tree; paint({ animate }); hooks.changed(); }
  // Undo moves and brings back cards; what a running card has been set to stays as it is.
  function restore(text) {
    const then = JSON.parse(text), now = space.modules;
    for (const id of [...nodes.keys()]) if (!then.modules[id]) drop(id);
    space.modules = Object.fromEntries(Object.entries(then.modules).map(([id, m]) => [id, now[id] || m])); space.tree = then.tree;
    const fresh = Object.keys(space.modules).filter(id => !nodes.has(id)); fresh.forEach(frame); paint({ animate: true }); fresh.forEach(fill); hooks.changed();
  }
  const travel = (from, to) => { if (!from.length) return false; to.push(snapshot()); restore(from.pop()); return true; };

  // ---------- cards ----------
  const titleOf = id => space.modules[id].title || hooks.definition(space.modules[id].type).title;
  function frame(id) {
    const rec = space.modules[id], def = hooks.definition(rec.type), slot = h('div.card-slot'), body = h('div.card-body', { className: 'card-body ' + (def.body || '') });
    const title = h('button.card-title', { type: 'button', title: '点开这个模块，单独研究', onclick: () => { if (!title.moved) hooks.enter(id); } }, titleOf(id));
    const head = h('header.card-head', { tabIndex: 0, 'aria-label': `${def.title}：Alt+方向键移动，Alt+Shift+方向键调整大小，回车点开` }, title, slot,
      h('span.card-tools', h('button.icon-btn.small.pin', { type: 'button', title: '留在界面上', 'aria-label': '留在界面上', onclick: () => pin(id) }, icon('pin', 14)), h('button.icon-btn.small.enter', { type: 'button', title: '点开', 'aria-label': '点开', onclick: () => hooks.enter(id) }, icon('max', 14)), h('button.icon-btn.small', { type: 'button', title: '更多', 'aria-label': '更多', onclick: e => menu(e.currentTarget, items(id), { align: 'right' }) }, icon('more', 14)), h('button.icon-btn.small', { type: 'button', title: '关闭', 'aria-label': '关闭', onclick: () => close(id) }, icon('close', 14))));
    const node = h('section.card', { className: 'card' + (def.bare ? ' bare' : '') + (rec.preview ? ' is-preview' : ''), data: { id, type: rec.type }, 'aria-label': def.title }, head, body);
    node.parts = { slot, body, title }; nodes.set(id, node); host.insertBefore(node, hint); tint(id);
    head.addEventListener('pointerdown', e => press(e, { id, node, head })); head.addEventListener('keydown', e => keys(e, id));
    head.addEventListener('dblclick', e => { if (!e.target.closest('button,input,select')) hooks.enter(id); });
    node.addEventListener('pointerdown', () => { for (const [k, n] of nodes) n.classList.toggle('is-active', k === id); }, true);
  }
  const fill = id => { const { body, slot } = nodes.get(id).parts; hooks.mount(id, body, slot); };
  function drop(id) { hooks.unmount(id); nodes.get(id)?.remove(); nodes.delete(id); }
  function pin(id) { if (!space.modules[id]?.preview) return; delete space.modules[id].preview; nodes.get(id).classList.remove('is-preview'); hooks.changed(); }
  // Everything shares one group by default; only a card that left it carries a mark.
  function tint(id) { const c = CHANNELS.find(x => x.id === space.modules[id].channel), node = nodes.get(id); node.classList.toggle('is-linked', space.modules[id].channel !== 'A' && space.modules[id].channel !== 'P'); node.style.setProperty('--link', c ? c.color : 'var(--ink3)'); }
  function setLink(id, channel) { const before = space.modules[id].channel; if (before === channel) return; space.modules[id].channel = channel; tint(id); hooks.relink(id, before); hooks.changed(); }
  const items = id => { const now = space.modules[id].channel, own = hooks.menuFor(id) || []; return [...own, own.length && '-', { label: '点开单独研究', icon: 'max', run: () => hooks.enter(id) }, { label: '放到单独的窗口', icon: 'popout', run: () => hooks.popout(id) }, ...(now === 'P' ? [] : ['-', { title: '联动：同组共用股票和策略' }, ...CHANNELS.map(c => ({ label: c.name + '组', swatch: c.color, checked: now === c.id, run: () => setLink(id, c.id) })), { label: '不联动', checked: !now, run: () => setLink(id, null) }]), '-', { label: '关闭', icon: 'close', danger: true, run: () => close(id) }]; };

  const name = type => { let id; do id = type + '-' + Math.random().toString(36).slice(2, 7); while (space.modules[id]); return id; };
  // A new card goes to the bottom right corner, unless it was dropped somewhere on purpose. One
  // opened from the outline is a preview: the next one takes its place until it is kept.
  function insert(type, { settings = {}, channel = 'A', title, preview = false, plan } = {}) {
    const def = hooks.definition(type), id = name(type), before = snapshot(), old = preview && Object.keys(space.modules).find(k => space.modules[k].preview), want = { ...WANT, ...def.want, min: def.min || MIN };
    space.modules[id] = { type, channel, settings, ...(title && { title }), ...(preview && { preview: true }) };
    let tree;
    if (old) { tree = rename(space.tree, old, id); drop(old); delete space.modules[old]; }
    else tree = plan ? place(space.tree, id, plan) : add(space.tree, id, { box: box(), want, min: least });
    mark(before); space.tree = tree; frame(id); front = id; paint({ animate: true }); fill(id); hooks.changed(); flash(id);
    if ([...cards].some(([k, r]) => r.w < least(k).w - 1 || r.h < least(k).h - 1)) hooks.crowded?.();
    return id;
  }
  const place = (tree, id, plan) => plan.kind === 'rim' ? rim(tree, id, plan.side) : plan.kind === 'side' ? put(tree, id, plan.target, plan.side) : tree;
  function close(id) { const before = snapshot(); drop(id); delete space.modules[id]; mark(before); space.tree = remove(space.tree, id); paint({ animate: true }); hooks.changed(); }
  function flash(id) { const node = nodes.get(id); if (!node) return; if (single()) { front = id; paint(); } node.classList.remove('flash'); requestAnimationFrame(() => node.classList.add('flash')); setTimeout(() => node.classList.remove('flash'), 1100); }

  // ---------- gestures ----------
  // One tracker for moving, adding and resizing: nothing happens before the pointer has travelled
  // a little, Esc takes it back.
  function follow(e, { start, move, end }) {
    const from = { x: e.clientX, y: e.clientY }; let last = e, on = false, frameId = 0;
    const tick = () => { frameId = 0; move(last, last.clientX - from.x, last.clientY - from.y); };
    const moved = e => { last = e; if (!on) { if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < START) return; on = true; gesture = true; start(e); } frameId ||= requestAnimationFrame(tick); };
    const stop = keep => { cancelAnimationFrame(frameId); removeEventListener('pointermove', moved); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', esc, true); if (on && keep) move(last, last.clientX - from.x, last.clientY - from.y); gesture = null; end(on && keep, on); };
    const up = () => stop(true), cancel = () => stop(false), esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(false); } };
    addEventListener('pointermove', moved); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true);
  }
  // Shared by a card on the board and one coming out of the library.
  function carry(e, { id, label, onEnd }) {
    const root = document.documentElement, ghost = h('div.drag-ghost', label); let plan = null;
    follow(e, {
      start(e) { root.classList.add('is-moving'); document.body.append(ghost); try { e.target.setPointerCapture?.(e.pointerId); } catch {} },
      move(e) {
        const r = host.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        ghost.style.transform = `translate(${e.clientX + 12}px,${e.clientY + 10}px)`;
        plan = x < 0 || y < 0 || x > r.width || y > r.height ? null : dropAt(cards, box(), x, y, id) || (space.tree ? null : { kind: 'rim', side: 'left', rect: box() });
        hint.hidden = !plan; if (plan) { Object.assign(hint.style, px(plan.rect)); hint.dataset.kind = plan.kind; hint.firstChild.textContent = SAYS[plan.kind === 'side' || plan.kind === 'rim' ? plan.side : plan.kind]; }
      },
      end(keep, moved) { root.classList.remove('is-moving'); ghost.remove(); hint.hidden = true; onEnd(keep ? plan : null, moved); }
    });
  }
  function press(e, { id, node }) {
    const { title } = node.parts; title.moved = false;
    if (e.button || gesture || single() || e.target.closest('button:not(.card-title),input,select,a,textarea,[contenteditable]')) return;
    carry(e, { id, label: titleOf(id), onEnd(plan, moved) {
      node.classList.remove('is-dragging'); if (moved) { title.moved = true; setTimeout(() => { title.moved = false; }, 0); }
      if (!plan || plan.kind === 'stay') return;
      pin(id); commit(plan.kind === 'swap' ? swap(space.tree, id, plan.target) : place(remove(space.tree, id), id, plan));
    } });
    node.classList.toggle('is-dragging', false);
  }
  function splitter() {
    const el = h('div.splitter', { role: 'separator', tabIndex: 0, 'aria-label': '拖动调整大小' }), self = { el, bar: null }; host.append(el);
    const shift = (delta, base) => { space.tree = slide(base, self.held || self.bar, delta); };
    el.addEventListener('pointerdown', e => {
      if (e.button || gesture) return; e.preventDefault();
      const base = space.tree, before = snapshot(), across = self.bar.dir === 'row'; self.held = self.bar;
      follow(e, { start() { document.documentElement.classList.add(across ? 'is-sizing-x' : 'is-sizing-y'); el.classList.add('is-held'); }, move(_, dx, dy) { shift(across ? dx : dy, base); paint(); }, end(keep, moved) { document.documentElement.classList.remove('is-sizing-x', 'is-sizing-y'); el.classList.remove('is-held'); self.held = null; if (!keep) { space.tree = base; paint(); } else if (moved) { mark(before); hooks.changed(); } } });
    });
    el.addEventListener('dblclick', () => { const { path, dir } = self.bar, before = snapshot(), tree = structuredClone(space.tree), node = path.reduce((n, i) => n.kids[i], tree); node.size = node.kids.map(() => 1 / node.kids.length); commit(tree, { before }); void dir; });
    el.addEventListener('keydown', e => { const step = { ArrowLeft: -20, ArrowUp: -20, ArrowRight: 20, ArrowDown: 20 }[e.key]; if (!step) return; e.preventDefault(); commit(slide(space.tree, self.bar, step), { animate: false }); });
    return self;
  }
  function keys(e, id) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter') { e.preventDefault(); hooks.enter(id); return; }
    const side = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'top', ArrowDown: 'bottom' }[e.key];
    if (!side || !e.altKey || single()) return; e.preventDefault();
    if (!e.shiftKey) { const other = neighbour(cards, id, side); if (other) { pin(id); commit(swap(space.tree, id, other)); } return; }
    // The border that moves is the far one, or the near one for a card that already touches the edge.
    const r = cards.get(id), across = side === 'left' || side === 'right', delta = side === 'left' || side === 'top' ? -24 : 24;
    const touch = b => b.bar.dir === (across ? 'row' : 'col') && (across ? b.bar.y < r.y + r.h && b.bar.y + b.bar.h > r.y : b.bar.x < r.x + r.w && b.bar.x + b.bar.w > r.x), far = bars.find(b => touch(b) && Math.abs((across ? b.bar.x - r.x - r.w : b.bar.y - r.y - r.h)) < 2), near = bars.find(b => touch(b) && Math.abs((across ? b.bar.x + b.bar.w - r.x : b.bar.y + b.bar.h - r.y)) < 2), hit = far || near;
    if (hit) commit(slide(space.tree, hit.bar, delta), { animate: false });
  }

  const watch = new ResizeObserver(() => paint()); watch.observe(host);

  return {
    open(next) {
      for (const id of [...nodes.keys()]) drop(id); past.length = future.length = 0; front = null;
      const known = new Set(Object.keys(next.modules)); space = next; space.tree = clean(next.tree, known);
      const used = new Set(ids(space.tree)); for (const id of known) if (!used.has(id)) delete space.modules[id];
      const all = Object.keys(space.modules); all.forEach(frame); paint(); all.forEach(fill);
    },
    insert, close, flash, pin, setLink, paint,
    // Pressing an entry of the library: a click adds it, a drag puts it where it is dropped.
    beginAdd(e, type, options = {}, done) { carry(e, { id: null, label: options.title || hooks.definition(type).title, onEnd(plan, moved) { if (!moved) insert(type, options); else if (plan) insert(type, { ...options, plan: plan.kind === 'swap' || plan.kind === 'stay' ? { kind: 'side', target: plan.target, side: 'bottom' } : plan }); done?.(!moved || !!plan); } }); },
    undo: () => travel(past, future), redo: () => travel(future, past), get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; },
    retitle(id, text) { nodes.get(id)?.parts.title.replaceChildren(text); },
    get space() { return space; }, get blank() { return blank; }, get cards() { return cards; }, node: id => nodes.get(id), find: test => Object.keys(space.modules).find(id => test(space.modules[id], id))
  };
}
