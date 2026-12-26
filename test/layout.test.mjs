import test from 'node:test';
import assert from 'node:assert/strict';
import { add, clean, dropAt, GAP, ids, leaf, least, measure, neighbour, put, remove, rim, slide, swap, tidy } from '../public/app/layout.js';
import { rng } from '../core/math.mjs';

const box = { x: 0, y: 0, w: 1600, h: 900 }, min = () => ({ w: 180, h: 110 }), want = { w: 340, h: 280, min: { w: 180, h: 110 } };
const board = () => ({ dir: 'row', kids: [leaf('outline'), { dir: 'col', kids: [leaf('chart'), leaf('report')], size: [0.65, 0.35] }, { dir: 'col', kids: [leaf('plan'), leaf('watch')], size: [0.5, 0.5] }], size: [0.17, 0.55, 0.28] });

// Whatever happens, the cards cover the board exactly: no overlap, no hole beyond the gaps, no overflow.
function covers(tree, b = box) {
  const { cards, bars } = measure(tree, b, min), list = [...cards.values()];
  for (const r of list) assert.ok(r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h && r.w > 0 && r.h > 0, JSON.stringify(r));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const p = list[i], q = list[j]; assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, 'overlap'); }
  const area = list.reduce((s, r) => s + r.w * r.h, 0) + bars.reduce((s, r) => s + r.w * r.h, 0);
  assert.ok(Math.abs(area - b.w * b.h) < b.w * b.h * 0.004, `area ${area} of ${b.w * b.h}`);
}

test('the board always fills its box', () => { covers(board()); covers(board(), { x: 0, y: 0, w: 1000, h: 560 }); covers(leaf('one')); });

test('a new card lands in the bottom right corner and squeezes the ones above', () => {
  const before = measure(board(), box, min).cards, tree = add(board(), 'new', { box, want, min }), { cards } = measure(tree, box, min), r = cards.get('new');
  assert.equal(r.x + r.w, box.w); assert.equal(r.y + r.h, box.h);
  assert.ok(cards.get('plan').h < before.get('plan').h && cards.get('watch').h < before.get('watch').h);
  for (const id of ['outline', 'chart', 'report']) assert.deepEqual(cards.get(id), before.get(id));
  assert.ok(Math.abs(r.h - 280) < 12, 'height ' + r.h);
  covers(tree);
});

test('beside a lone wide card the new one becomes a column, and the next goes under it', () => {
  const one = add(leaf('chart'), 'a', { box, want, min }), first = measure(one, box, min).cards.get('a');
  assert.equal(first.h, box.h); assert.ok(first.w > 300 && first.w < 400);
  const two = measure(add(one, 'b', { box, want, min }), box, min).cards, b = two.get('b');
  assert.equal(b.x, first.x); assert.equal(b.y + b.h, box.h); assert.ok(two.get('a').h < box.h);
});

test('many new cards stay usable for as long as there is room', () => {
  let tree = board();
  for (let i = 0; i < 9; i++) { tree = add(tree, 'n' + i, { box, want, min }); covers(tree); const { cards } = measure(tree, box, min), r = cards.get('n' + i); assert.ok(r.y + r.h === box.h && r.x + r.w === box.w, 'corner ' + i); for (const c of cards.values()) assert.ok(c.w >= 179 && c.h >= 109, 'too small after ' + i); }
});

test('a bar moves only its neighbours until they reach their minimum', () => {
  const tree = { dir: 'col', kids: [leaf('a'), leaf('b'), leaf('c')], size: [0.4, 0.3, 0.3] }, bar = measure(tree, box, min).bars[0], before = measure(tree, box, min).cards;
  const near = measure(slide(tree, bar, 50), box, min).cards;
  assert.equal(near.get('a').h, before.get('a').h + 50); assert.equal(near.get('c').h, before.get('c').h);
  const far = measure(slide(tree, bar, 5000), box, min).cards;
  assert.equal(far.get('b').h, 110); assert.equal(far.get('c').h, 110); covers(slide(tree, bar, 5000));
  const up = measure(slide(tree, bar, -5000), box, min).cards; assert.equal(up.get('a').h, 110);
});

test('moving, swapping and removing keep every other card', () => {
  const tree = board(), moved = put(remove(tree, 'watch'), 'watch', 'chart', 'left');
  assert.deepEqual(ids(moved).sort(), ids(tree).sort()); covers(moved);
  const swapped = measure(swap(tree, 'chart', 'watch'), box, min).cards, plain = measure(tree, box, min).cards;
  assert.deepEqual(swapped.get('watch'), plain.get('chart')); assert.deepEqual(swapped.get('chart'), plain.get('watch'));
  const less = remove(tree, 'report'); assert.deepEqual(ids(less).sort(), ['chart', 'outline', 'plan', 'watch']); covers(less);
  assert.equal(remove(leaf('x'), 'x'), null); covers(rim(tree, 'edge', 'bottom'));
});

test('nested rows collapse and saved layouts are checked', () => {
  const t = tidy({ dir: 'row', kids: [{ dir: 'row', kids: [leaf('a'), leaf('b')], size: [0.5, 0.5] }, leaf('c')], size: [0.6, 0.4] });
  assert.equal(t.kids.length, 3); assert.ok(Math.abs(t.size[0] - 0.3) < 1e-9);
  const dirty = { dir: 'row', kids: [leaf('a'), leaf('a'), leaf('ghost'), null, { dir: 'diagonal', kids: [] }, { dir: 'col', kids: [leaf('b')], size: ['x'] }], size: [1, 2] };
  assert.deepEqual(ids(clean(dirty, new Set(['a', 'b']))), ['a', 'b']); assert.equal(clean('nonsense', new Set()), null);
});

test('drop zones: middle swaps, sides split, the board edge takes a whole side', () => {
  const { cards } = measure(board(), box, min), c = cards.get('chart');
  assert.equal(dropAt(cards, box, c.x + c.w / 2, c.y + c.h / 2, 'watch').kind, 'swap');
  assert.deepEqual([dropAt(cards, box, c.x + 40, c.y + c.h / 2, 'watch')].map(d => [d.kind, d.side]), [['side', 'left']]);
  assert.equal(dropAt(cards, box, 4, 400, 'watch').kind, 'rim'); assert.equal(dropAt(cards, box, c.x + c.w / 2, c.y + c.h / 2, 'chart').kind, 'stay');
  assert.equal(neighbour(cards, 'chart', 'right'), 'plan'); assert.equal(neighbour(cards, 'chart', 'bottom'), 'report'); assert.equal(neighbour(cards, 'outline', 'left'), null);
});

test('hundreds of random operations never break the board', () => {
  const random = rng(4); let tree = leaf('m0'), next = 1;
  for (let i = 0; i < 700; i++) {
    const all = ids(tree), a = random.pick(all), b = random.pick(all), b2 = { x: 0, y: 0, w: 700 + random.int(1600), h: 420 + random.int(900) }, side = random.pick(['left', 'right', 'top', 'bottom']);
    const dice = random.next();
    if (dice < 0.3 && all.length < 14) tree = add(tree, 'm' + next++, { box: b2, want: { ...want, w: 200 + random.int(500), h: 150 + random.int(400) }, min });
    else if (dice < 0.45 && all.length > 1) tree = remove(tree, a);
    else if (dice < 0.65 && a !== b) tree = put(remove(tree, a), a, b, side);
    else if (dice < 0.75 && a !== b) tree = swap(tree, a, b);
    else if (dice < 0.8 && all.length > 1) tree = rim(remove(tree, a), a, side);
    else { const { bars } = measure(tree, b2, min); if (bars.length) tree = slide(tree, random.pick(bars), random.int(900) - 450); }
    assert.equal(new Set(ids(tree)).size, ids(tree).length); covers(tree, b2);
  }
  assert.ok(least(tree, min).w >= 180);
});
