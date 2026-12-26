// Geometry of the board, free of any DOM. The board is a tree that always fills its box:
//   { id }                                 one card
//   { dir: 'row' | 'col', kids, size }     side by side or stacked; `size` holds shares adding up to 1
// Every operation returns a new tree, so undo only has to keep the old one.
export const GAP = 6;

const sum = a => a.reduce((x, y) => x + y, 0), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isLeaf = n => n?.id !== undefined, row = side => side === 'left' || side === 'right', first = side => side === 'left' || side === 'top';
export const leaf = id => ({ id });
export const ids = node => !node ? [] : isLeaf(node) ? [node.id] : node.kids.flatMap(ids);
const at = (node, path) => path.reduce((n, i) => n.kids[i], node);

// Drops empty branches, unwraps single children and merges a row that sits inside a row.
export function tidy(node) {
  if (!node || isLeaf(node)) return node || null;
  const kids = [], size = [];
  node.kids.forEach((kid, i) => {
    const k = tidy(kid), share = node.size?.[i] > 0 ? node.size[i] : 1 / node.kids.length;
    if (!k) return;
    if (!isLeaf(k) && k.dir === node.dir) k.kids.forEach((x, j) => { kids.push(x); size.push(share * k.size[j]); });
    else { kids.push(k); size.push(share); }
  });
  if (kids.length < 2) return kids[0] || null;
  const all = sum(size);
  return { dir: node.dir, kids, size: size.map(s => s / all) };
}

// A saved layout is outside data: unknown cards, doubles and broken branches are left out.
export function clean(node, known) {
  const seen = new Set();
  const go = n => {
    if (!n || typeof n !== 'object') return null;
    if (typeof n.id === 'string') return known.has(n.id) && !seen.has(n.id) ? (seen.add(n.id), leaf(n.id)) : null;
    return ['row', 'col'].includes(n.dir) && Array.isArray(n.kids) ? { dir: n.dir, kids: n.kids.map(go), size: n.kids.map((_, i) => Number.isFinite(n.size?.[i]) && n.size[i] > 0 ? n.size[i] : 1 / n.kids.length) } : null;
  };
  return tidy(go(node));
}

// The smallest box a branch is still usable in. `min(id)` gives { w, h } for one card.
export function least(node, min) {
  if (isLeaf(node)) return min(node.id);
  const all = node.kids.map(k => least(k, min)), gaps = GAP * (all.length - 1), w = all.map(m => m.w), h = all.map(m => m.h);
  return node.dir === 'row' ? { w: sum(w) + gaps, h: Math.max(...h) } : { w: Math.max(...w), h: sum(h) + gaps };
}

// Splits `total` pixels by share. Nobody goes under its minimum while others still have room to give.
function split(total, size, floor) {
  const need = sum(floor);
  if (need >= total) return floor.map(f => f / need * Math.max(0, total));
  const out = size.map(s => s * total), fixed = out.map(() => false);
  for (;;) {
    let low = false;
    out.forEach((v, i) => { if (!fixed[i] && v < floor[i] - 0.01) { out[i] = floor[i]; fixed[i] = low = true; } });
    if (!low) return out;
    const rest = total - sum(out.filter((_, i) => fixed[i])), open = sum(size.filter((_, i) => !fixed[i]));
    out.forEach((_, i) => { if (!fixed[i]) out[i] = size[i] / open * rest; });
  }
}

// Pixel boxes of all cards, and the bars between them that can be dragged.
export function measure(root, box, min) {
  const cards = new Map(), bars = [];
  const place = (node, b, path) => {
    if (isLeaf(node)) { const x = Math.round(b.x), y = Math.round(b.y); cards.set(node.id, { x, y, w: Math.round(b.x + b.w) - x, h: Math.round(b.y + b.h) - y }); return; }
    const across = node.dir === 'row', floor = node.kids.map(k => { const m = least(k, min); return across ? m.w : m.h; }), px = split((across ? b.w : b.h) - GAP * (node.kids.length - 1), node.size, floor);
    let pos = across ? b.x : b.y;
    node.kids.forEach((kid, i) => {
      place(kid, across ? { x: pos, y: b.y, w: px[i], h: b.h } : { x: b.x, y: pos, w: b.w, h: px[i] }, [...path, i]);
      pos += px[i];
      if (i < node.kids.length - 1) bars.push({ path, i, dir: node.dir, px, floor, ...(across ? { x: pos, y: b.y, w: GAP, h: b.h } : { x: b.x, y: pos, w: b.w, h: GAP }) });
      pos += GAP;
    });
  };
  if (root) place(root, box, []);
  return { cards, bars };
}

// Drags one bar. The neighbour gives way first, then the ones behind it, never below their minimum.
export function slide(root, { path, i, px, floor }, delta) {
  const next = [...px], order = delta > 0 ? next.map((_, k) => k).slice(i + 1) : next.map((_, k) => k).slice(0, i + 1).reverse();
  let left = Math.abs(delta);
  for (const k of order) { const give = Math.min(left, Math.max(0, next[k] - floor[k])); next[k] -= give; left -= give; }
  next[delta > 0 ? i : i + 1] += Math.abs(delta) - left;
  const tree = structuredClone(root), all = sum(next);
  at(tree, path).size = next.map(v => v / all);
  return tree;
}

const map = (node, fn) => isLeaf(node) ? fn(node) : { ...node, kids: node.kids.map(k => k && map(k, fn)) };
export const remove = (root, id) => root && tidy(map(root, n => n.id === id ? null : n));
export const rename = (root, from, to) => map(root, n => leaf(n.id === from ? to : n.id));
export const swap = (root, a, b) => map(root, n => leaf(n.id === a ? b : n.id === b ? a : n.id));
const pair = (node, id, side, share) => ({ dir: row(side) ? 'row' : 'col', kids: first(side) ? [leaf(id), node] : [node, leaf(id)], size: first(side) ? [share, 1 - share] : [1 - share, share] });
// Next to one card, or along a whole edge of the board.
export const put = (root, id, target, side, share = 0.5) => tidy(map(root, n => n.id === target ? pair(n, id, side, share) : n));
export const rim = (root, id, side, share = 0.28) => root ? tidy(pair(root, id, side, share)) : leaf(id);

// A new card always lands in the bottom right corner at a size that suits it, and the cards above
// it make room. Only where they would become unusable does it go beside them instead.
export function add(root, id, { box, want, min }) {
  if (!root) return leaf(id);
  const trail = []; for (let n = root, path = []; ;) { trail.push({ n, path }); if (isLeaf(n)) break; path = [...path, n.kids.length - 1]; n = n.kids.at(-1); }
  const limit = x => x === id ? want.min : min(x), { cards } = measure(root, box, min), corner = trail.at(-1).n.id, c = cards.get(corner);
  const tall = h => clamp(want.h / h, 0.2, 0.45), wide = w => clamp(want.w / w, 0.18, 0.42), tries = [];
  const column = trail.findLast(({ n }) => n.dir === 'col');
  if (column) {
    const boxes = ids(column.n).map(k => cards.get(k)), left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.w)), top = Math.min(...boxes.map(b => b.y)), end = Math.max(...boxes.map(b => b.y + b.h));
    if (right - left <= want.w * 2.2) tries.push(() => { const tree = structuredClone(root), n = at(tree, column.path), share = tall(end - top); n.kids.push(leaf(id)); n.size = [...n.size.map(s => s * (1 - share)), share]; return tidy(tree); });
  }
  // A lone wide card gets a column beside it: a strip along its whole width would suit nobody.
  if (c.w > want.w * 2.2) tries.push(() => put(root, id, corner, 'right', wide(c.w)));
  tries.push(() => put(root, id, corner, 'bottom', tall(c.h)), () => put(root, id, corner, 'right', wide(c.w)), () => rim(root, id, 'right', wide(box.w)));
  const fits = tree => [...measure(tree, box, limit).cards].every(([k, r]) => r.w >= limit(k).w - 1 && r.h >= limit(k).h - 1);
  return (tries.find(make => fits(make())) || tries[0])();
}

// What would happen if a card were dropped at this point: { kind, target, side, rect }.
export function dropAt(cards, box, x, y, id) {
  const edge = 16, near = x - box.x < edge ? 'left' : box.x + box.w - x < edge ? 'right' : y - box.y < edge ? 'top' : box.y + box.h - y < edge ? 'bottom' : null;
  const part = (r, side, share) => row(side) ? { ...r, w: r.w * share, x: side === 'left' ? r.x : r.x + r.w * (1 - share) } : { ...r, h: r.h * share, y: side === 'top' ? r.y : r.y + r.h * (1 - share) };
  if (near && cards.size > 1) return { kind: 'rim', side: near, rect: part(box, near, 0.28) };
  const hit = [...cards].find(([, r]) => x >= r.x - GAP / 2 && x <= r.x + r.w + GAP / 2 && y >= r.y - GAP / 2 && y <= r.y + r.h + GAP / 2);
  if (!hit) return null;
  const [target, r] = hit;
  if (target === id) return { kind: 'stay', target, rect: r };
  const u = (x - r.x) / r.w, v = (y - r.y) / r.h, sides = { left: u, right: 1 - u, top: v, bottom: 1 - v }, [side, far] = Object.entries(sides).sort((a, b) => a[1] - b[1])[0];
  return far > 0.3 && cards.has(id) ? { kind: 'swap', target, rect: r } : { kind: 'side', target, side, rect: part(r, side, 0.5) };
}

// The closest card in one direction, for moving with the keyboard.
export function neighbour(cards, id, side) {
  const a = cards.get(id), over = (p, q, r, s) => Math.min(q, s) - Math.max(p, r);
  const found = [...cards].filter(([k, b]) => k !== id && (row(side) ? over(a.y, a.y + a.h, b.y, b.y + b.h) > 1 : over(a.x, a.x + a.w, b.x, b.x + b.w) > 1)).map(([k, b]) => [k, side === 'left' ? a.x - b.x - b.w : side === 'right' ? b.x - a.x - a.w : side === 'top' ? a.y - b.y - b.h : b.y - a.y - a.h]);
  return found.filter(([, d]) => d >= 0).sort((p, q) => p[1] - q[1])[0]?.[0] || null;
}
