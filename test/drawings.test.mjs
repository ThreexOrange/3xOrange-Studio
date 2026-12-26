import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/chart/chart-drawings.js';
import { digits } from '../public/chart/chart-view.js';

const { validObjects, follow } = globalThis.OrangeDrawingMath;
const line = (id, price = 10) => validObjects([{ id, type: 'trend', points: [{ time: 1, price }, { time: 2, price: price + 1 }] }])[0];
const ids = list => list.map(o => o.id);

test('undo in one chart leaves what was drawn in another chart', () => {
  // This chart drew A; its undo step is the empty chart. Then the other chart draws B.
  assert.deepEqual(ids(follow([], [line('A')], [line('A'), line('B')])), ['B']);
  // This chart had taken A back; redo must bring A back and keep B.
  assert.deepEqual(ids(follow([line('A')], [], [line('B')])), ['A', 'B']);
  // The other chart deleted B: neither undo nor redo here may bring it back.
  assert.deepEqual(ids(follow([line('B')], [line('A'), line('B')], [line('A')])), []);
});

test('a line moved in another chart keeps its new place, a line moved here goes back', () => {
  const moved = follow([line('A', 10)], [line('A', 10)], [line('A', 20)]);
  assert.equal(moved[0].points[0].price, 20);
  // Here A went from 10 to 15; the other chart only added B. Undo still returns A to 10.
  const own = follow([line('A', 10)], [line('A', 15)], [line('A', 15), line('B')]);
  assert.equal(own.find(o => o.id === 'A').points[0].price, 10);
  assert.deepEqual(ids(own), ['A', 'B']);
  // Undoing "draw A" removes A even if the other chart has moved it since.
  assert.deepEqual(ids(follow([], [line('A', 10)], [line('A', 20)])), []);
});

test('undo steps are copies, so later edits do not leak into them', () => {
  const after = [line('A'), line('B')], step = follow([], [line('A')], after);
  after[1].color = '#000000';
  assert.notEqual(step[0].color, '#000000');
});

test('the price axis shows the digits the prices have, not more', () => {
  const bars = (...prices) => prices.map(x => ({ open: x, high: x, low: x, close: x }));
  assert.equal(digits(bars(4.45, 4.56, 4.32)), 2); assert.equal(digits(bars(4.455, 4.32)), 3); assert.equal(digits(bars(1.23456, 4.32)), 4, 'never more than a price of this size gets');
  assert.equal(digits(bars(1234.5678)), 2); assert.equal(digits(bars(0.0123)), 4); assert.equal(digits(bars(1 / 3)), 6); assert.equal(digits([]), 2);
});
