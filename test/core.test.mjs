import test from 'node:test';
import assert from 'node:assert/strict';
import { market, stock, flat } from './helpers.mjs';
import { features, marketIndex } from '../core/market.mjs';
import * as M from '../core/math.mjs';
import { runTrade } from '../core/trades.mjs';
import { outcome } from '../core/blind.mjs';
import { account, ruin } from '../core/portfolio.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('rolling windows match a direct calculation and never cross a data break', () => {
  const r = M.rng(4), a = Float64Array.from({ length: 200 }, () => r.normal()), start = Int32Array.from(a, (_, i) => i < 90 ? 0 : 90);
  const slow = (t, n, f) => f(Array.from(a.slice(t - n + 1, t + 1)));
  const sd = x => { const m = M.mean(x); return Math.sqrt(M.mean(x.map(v => (v - m) ** 2))); };
  const mean = M.rollMean(a, 10, start), std = M.rollStd(a, 10, start), top = M.priorExtreme(a, 10, start), bottom = M.priorExtreme(a, 10, start, -1);
  for (let t = 0; t < 200; t++) {
    const ok = t - 9 >= start[t], prior = t - 10 >= start[t];
    assert.equal(Number.isFinite(mean[t]), ok, 'mean ' + t);
    if (ok) { near(mean[t], slow(t, 10, M.mean)); near(std[t], slow(t, 10, sd)); }
    assert.equal(Number.isFinite(top[t]), prior, 'top ' + t);
    if (prior) { assert.equal(top[t], Math.max(...a.slice(t - 10, t))); assert.equal(bottom[t], Math.min(...a.slice(t - 10, t))); }
  }
});

test('changing the future never changes a feature that was already known', () => {
  const r = M.rng(9), bars = []; let p = 10;
  for (let i = 0; i < 400; i++) { const o = p; p *= 1 + r.normal() * 0.03; bars.push([o, Math.max(o, p) * 1.01, Math.min(o, p) * 0.99, p, 1e6 * (1 + r.next())]); }
  const cut = 300, other = bars.map((b, i) => i <= cut ? b : [b[0] * 3, b[1] * 3, b[2] * 3, b[3] * 3, 9e6]);
  const a = features(market([stock('A', bars)]).symbols[0]), b = features(market([stock('A', other)]).symbols[0]);
  for (const key of Object.keys(a)) for (let t = 0; t <= cut; t++) assert.ok(Object.is(a[key][t], b[key][t]) || Math.abs(a[key][t] - b[key][t]) < 1e-9 * Math.max(1, Math.abs(a[key][t])), `${key}[${t}]`);
});

// A quiet base with ATR 0.2, then a scripted move. The signal is bar 149, the fill bar 150.
const scripted = (tail, extra) => market([stock('X', [...flat(150), ...tail], extra)]).symbols[0];

test('a stop that is gapped over fills at the open, not at the stop', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], [8, 8.2, 7.9, 8.1, 1e6], [8, 8, 8, 8, 1e6]]);
  const t = runTrade(s, 149, 'atr', { slip: 0 });
  near(t.risk, 0.4, 1e-6);
  near(t.fills[0].price, 8);
  near(t.r, -5, 1e-4);
  assert.equal(t.reason, '初始止损');
});

test('when one bar touches both stop and target the stop is assumed first', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], [10, 12, 9, 11, 1e6], [11, 11, 11, 11, 1e6]]);
  near(runTrade(s, 149, 'fixed', { slip: 0 }).r, -1, 1e-6);
});

test('the trailing stop only starts working on the bar after it was computed', () => {
  const s = scripted([[10, 14, 9.9, 14, 1e6], [14, 14.1, 13.9, 14, 1e6], [9, 9, 9, 9, 1e6]]);
  const t = runTrade(s, 149, 'atr', { slip: 0 });
  assert.equal(t.exitDay, 152);
  near(t.fills[0].price, 9);
});

test('partial exits add up to the whole position', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], [10, 11.3, 10, 11.2, 1e6], [11.2, 12.5, 11.2, 12.4, 1e6], [7, 7, 7, 7, 1e6]]);
  const t = runTrade(s, 149, 'partial', { slip: 0 });
  near(t.fills.reduce((n, f) => n + f.part, 0), 1);
  near(t.r, (3 + 6 + (7 - 10) / 0.4) / 3, 1e-4);
});

test('the seal hides everything after it', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], ...Array.from({ length: 80 }, (_, i) => [11 + i, 12 + i, 10.5 + i, 11.5 + i, 1e6])]);
  const goal = { days: 60, times: 4 }, sealed = outcome(s, 149, goal, { slip: 0, lastDay: 155 }), open = outcome(s, 149, goal, { slip: 0 });
  assert.equal(sealed.hit, null);
  assert.equal(open.hit, true);
  assert.equal(runTrade(s, 149, 'time', { slip: 0, lastDay: 155 }).status, 'open');
  assert.equal(runTrade(s, 149, 'time', { slip: 0, lastDay: 149 }).status, 'unfilled');
});

test('a stock that stops trading is settled at its last price, one that is merely young is not', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], [10, 10.1, 9.8, 9.9, 1e6]]), last = s.day.at(-1);
  const gone = runTrade(s, 149, 'atr', { slip: 0, lastDay: last + 60 }), open = runTrade(s, 149, 'atr', { slip: 0, lastDay: last + 5 });
  assert.equal(gone.status, 'closed'); assert.equal(gone.reason, '停止交易，按最后价结算');
  near(gone.fills.at(-1).price, 9.9); near(gone.r, -0.1 / 0.4, 1e-4);
  assert.equal(open.status, 'open');
});

test('the account conserves money and respects its limits', () => {
  const s = scripted([[10, 10.1, 9.95, 10, 1e6], [10, 11, 10, 11, 1e6], [11, 12, 11, 12, 1e6], [7, 7, 7, 7, 1e6]]);
  const m = market([s]), t = runTrade(m.symbols[0], 149, 'atr', { slip: 0 });
  const a = account(m, [t], { risk: 0.01, maxWeight: 1 });
  near(a.final, 100000 * (1 + 0.01 * t.r), 1e-6);
  assert.equal(account(m, [t, { ...t }], { risk: 0.04, maxWeight: 1, maxGross: 1 }).skipped, 1);
});

test('ruin rises with the risk taken per trade', () => {
  const rs = [...Array(60).fill(-1), ...Array(25).fill(1), ...Array(10).fill(4), ...Array(4).fill(10), 30];
  const low = ruin(rs, { risk: 0.005, sims: 500 }), high = ruin(rs, { risk: 0.08, sims: 500 });
  assert.ok(high.ruin > low.ruin && high.fall[2] > low.fall[2]);
});

test('the index averages returns, not prices', () => {
  const m = market([stock('A', [[1, 1, 1, 1], [1, 1, 1, 1.1]]), stock('B', [[100, 100, 100, 100], [100, 100, 100, 90]])]);
  near(marketIndex(m).level[1], 100);
});
