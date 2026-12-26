import test from 'node:test';
import assert from 'node:assert/strict';
import { market, stock, flat } from './helpers.mjs';
import { choices, compose, GOAL, outcome, play, rises, tally, train } from '../core/blind.mjs';
import { demoMarket } from '../core/demo-market.mjs';
import { settings } from '../core/signals.mjs';

const demo = demoMarket(), T = demo.dates.length - 1;
const ramp = (n, from, to) => Array.from({ length: n }, (_, i) => { const p = from + (to - from) * (i + 1) / n, o = from + (to - from) * i / n; return [o, Math.max(o, p), Math.min(o, p), p, 1e6]; });

test('an answer only exists from the day the goal was reached or the window closed', () => {
  const s = market([stock('X', [...flat(150), ...ramp(20, 10, 18), ...flat(80, 18)])]).symbols[0], goal = { days: 30, times: 1.5 };
  const yes = outcome(s, 149, goal, { slip: 0 }); assert.equal(yes.hit, true); assert.equal(yes.known, 162);        // 10 -> 15 on the 13th bar
  assert.equal(outcome(s, 149, goal, { slip: 0, lastDay: 161 }).hit, null);
  const no = outcome(s, 100, goal, { slip: 0 }); assert.equal(no.hit, false); assert.equal(no.known, 130);
  assert.equal(outcome(s, 100, goal, { slip: 0, lastDay: 129 }).hit, null); assert.equal(outcome(s, s.c.length - 1, goal).hit, null);
});

test('a real move starts at its low and is only known once it got there', () => {
  const s = market([stock('X', [...flat(150), ...ramp(20, 10, 18), ...flat(80, 18), ...ramp(10, 18, 40)])]).symbols[0], list = rises(s, { days: 30, times: 1.5 }, { slip: 0 });
  assert.equal(list[0].known, 162); assert.ok(list[0].day >= 130 && list[0].day <= 150); assert.ok(list.at(-1).known > 249);
  for (const m of list) assert.ok(m.known - m.day <= 30 && s.h[m.end] >= s.c[m.t] * 1.5);
  // Slow reference: the first day on which any earlier close inside the window was beaten by the factor.
  const first = s.c.findIndex((_, k) => k > 0 && Array.from({ length: Math.min(30, k) }, (_, j) => s.c[k - 1 - j]).some(c => s.h[k] >= c * 1.5));
  assert.equal(list[0].end, first);
});

test('cutting the replay early gives the same record as if the future did not exist', () => {
  for (const every of [0, 63]) for (const id of ['E01', 'E02', 'E03']) {
    const version = { params: settings(id), goal: GOAL, every }, cut = 760;
    const whole = play(demo, id, version, { lastDay: T }), early = play(demo, id, version, { lastDay: cut });
    const view = (r, d) => ({ t: r.triggers.filter(x => x.day <= d).map(x => [x.id, x.t, x.rev, x.known <= d ? x.hit : null]), m: r.moves.filter(m => m.known <= d).map(m => [m.id, m.t, m.known, m.caught]), rounds: r.rounds.filter(x => x.day <= d).map(x => [x.day, x.params]) });
    assert.deepEqual(view(whole, cut), view(early, cut), id + ' every ' + every);
    assert.ok(whole.triggers.length > 10, id);
  }
});

test('rolling training only changes settings on its own dates and keeps the old triggers', () => {
  const r = train(demo, 'E02', { params: settings('E02'), goal: GOAL, every: 63 });
  assert.equal(r.sets, 9); assert.ok(r.rounds.length > 1, 'never learned anything');
  for (const x of r.rounds.slice(1)) assert.equal((x.day - 1 - 250 - GOAL.days) % 63, 0);
  for (const x of r.signals) { const round = r.rounds.filter(q => q.day <= x.day).at(-1); assert.equal(x.rev, round.n); }
  const by = new Map(); for (const x of r.signals) { assert.ok(!(x.t - by.get(x.id) < 20), 'cooldown'); by.set(x.id, x.t); }
  assert.equal(choices([{ id: 'a', min: 0, max: 10, step: 1 }], { a: 5 }).length, 5);
});

test('versions: the one in force speaks, older false alarms are kept apart, and counts add up', () => {
  const loose = { params: settings('E02', { beyond: 0, volume: 0.5 }), goal: GOAL }, strict = { params: settings('E02', { beyond: 1, volume: 2 }), goal: GOAL }, runs = [loose, strict].map(v => play(demo, 'E02', v));
  const both = compose([{ day: null }, { day: null }], runs);
  assert.deepEqual(both.triggers.map(x => x.t), runs[1].triggers.map(x => x.t)); assert.ok(both.old.length > 0 && both.old.every(x => x.v === 0 && x.hit === false));
  const later = compose([{ day: null }, { day: 700 }], runs);
  assert.ok(later.triggers.some(x => x.v === 0) && later.triggers.some(x => x.v === 1) && later.triggers.every(x => (x.day >= 700) === (x.v === 1)));
  assert.ok(later.old.every(x => x.day >= 700)); assert.ok(later.triggers.some(x => x.v === 0 && x.hit === false && later.cured(x, T) === true));
  const all = tally(later, T), n = later.triggers.length; assert.equal(all.n, n); assert.equal(all.hit + all.wrong + all.wait, n);
  let before = 0; for (let d = 200; d <= T; d += 50) { const c = tally(later, d); assert.ok(c.n >= before); before = c.n; assert.ok(c.wait >= 0 && c.hit + c.wrong + c.wait === c.n); }
  const one = later.triggers[0].id; assert.equal(tally(later, T, one).n, later.triggers.filter(x => x.id === one).length);
});
