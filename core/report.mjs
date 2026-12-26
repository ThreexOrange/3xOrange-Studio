// The test report: everything a finished stretch of testing can say, as plain numbers.
// It is computed for one day `day`; trades still open then, and answers not yet in, stay open.
import { mean, median } from './math.mjs';
import { tally } from './blind.mjs';

// Lists can be long enough to break Math.max(...list), so the extremes are walked.
const sum = a => a.reduce((x, y) => x + y, 0), some = a => a.length > 0, most = a => a.reduce((x, y) => Math.max(x, y), -Infinity), least = a => a.reduce((x, y) => Math.min(x, y), Infinity);
export function correlation(a, b) {
  const n = a.length, ma = mean(a), mb = mean(b); let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < n; i++) { xy += (a[i] - ma) * (b[i] - mb); xx += (a[i] - ma) ** 2; yy += (b[i] - mb) ** 2; }
  return n > 2 && xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
}
export function regression(x, y) {
  const mx = mean(x), my = mean(y); let xy = 0, xx = 0;
  for (let i = 0; i < x.length; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; }
  if (x.length < 3 || !xx) return null;
  const slope = xy / xx, base = my - slope * mx, rest = sum(x.map((v, i) => (y[i] - base - slope * v) ** 2));
  return { slope, base, error: Math.sqrt(rest / (x.length - 2)) };
}
const normal = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989422804 * Math.exp(-z * z / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; };

// Deepest fall: in money and as a share of the peak it fell from. The two can be different falls.
function falls(values, start) {
  let top = start, most = 0, mostAt = 0, share = 0, shareAt = 0, low = start;
  for (const v of values) { top = Math.max(top, v); low = Math.min(low, v); const d = top - v; if (d > most) { most = d; mostAt = d / top; } if (d / top > share) { share = d / top; shareAt = d; } }
  return { absolute: start - low, money: most, moneyShare: mostAt, share, shareMoney: shareAt };
}
function streaks(wins, profits) {
  const all = []; let k = 0;
  for (let i = 0; i < wins.length; i = k) { k = i; while (k < wins.length && wins[k] === wins[i]) k++; all.push({ win: wins[i], n: k - i, money: sum(profits.slice(i, k)) }); }
  const pick = win => { const list = all.filter(s => s.win === win); return some(list) ? { most: list.reduce((a, b) => b.n > a.n ? b : a), money: list.reduce((a, b) => Math.abs(b.money) > Math.abs(a.money) ? b : a), mean: mean(list.map(s => s.n)) } : null; };
  return { win: pick(true), loss: pick(false), runs: all.length };
}
// Classes for the distribution of results: in R where a stop defines the risk, otherwise in per cent.
const CUTS = { R: [-1, -0.5, 0, 1, 2, 3, 5, 10, 20], '%': [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.5, 1] };
function spread(trades, unit) {
  const cuts = CUTS[unit], show = v => unit === 'R' ? String(v).replace('-', '−') : String(Math.round(v * 100)).replace('-', '−') + '%', bins = [...cuts, Infinity].map((hi, i) => ({ name: i ? hi === Infinity ? show(cuts[i - 1]) + ' 以上' : `${show(cuts[i - 1])} 至 ${show(hi)}` : show(hi) + ' 以下', low: i ? cuts[i - 1] : null, n: 0, sum: 0 }));
  for (const t of trades) { const v = unit === 'R' ? t.r : t.gain; if (!Number.isFinite(v)) continue; const b = bins[cuts.findIndex(k => v < k) < 0 ? cuts.length : cuts.findIndex(k => v < k)]; b.n++; b.sum += t.profit; }
  return { unit, bins };
}
// Long series are drawn on a few hundred pixels: the last value of every stretch, the deepest fall in it.
function curve(days, equity, balance, start, room = 600) {
  const step = Math.max(1, Math.ceil(days.length / room)), out = { days: [], equity: [], balance: [], fall: [] }; let top = start, low = 0;
  for (let i = 0; i < days.length; i++) { top = Math.max(top, equity[i]); low = Math.min(low, equity[i] / top - 1); if ((i + 1) % step === 0 || i === days.length - 1) { out.days.push(days[i]); out.equity.push(equity[i]); out.balance.push(balance[i]); out.fall.push(low); low = 0; } }
  return out;
}
// A cloud of points stays readable up to a point; the largest results are always among those shown.
const some1500 = list => { if (list.length <= 1500) return list; const by = [...list].sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)), rest = by.slice(400), step = rest.length / 1100; return [...by.slice(0, 400), ...Array.from({ length: 1100 }, (_, i) => rest[Math.floor(i * step)])]; };
const every = (list, room) => list.length <= room ? list : Array.from({ length: room }, (_, i) => list[Math.round(i * (list.length - 1) / (room - 1))]);

/* record: from compose(); book: { days, equity, balance, gross, book, start, skipped } from an account;
 * rounds: training rounds of each version; versions: [{ name, day, note }];
 * priceAt(id, day): last close, for what is still held */
export function report({ dates, record, book, versions = [], rounds = [], day, r = true, priceAt }) {
  const over = t => t.status === 'closed' && t.exitDay <= day, all = book.book.filter(t => t.entryDay <= day), closed = all.filter(over).sort((a, b) => a.exitDay - b.exitDay || a.entryDay - b.entryDay), n = closed.length;
  const size = book.days.findLastIndex(d => d <= day) + 1, days = book.days.slice(0, size), equity = book.equity.slice(0, size), balance = book.balance.slice(0, size), { start } = book;
  const profits = closed.map(t => t.profit), wins = closed.filter(t => t.profit > 0), losses = closed.filter(t => t.profit <= 0), net = sum(profits), won = sum(wins.map(t => t.profit)), lost = sum(losses.map(t => t.profit));
  const daily = equity.map((v, i) => v / (i ? equity[i - 1] : start) - 1), sd = Math.sqrt(mean(daily.map(x => (x - mean(daily)) ** 2)));
  const years = size > 1 ? (Date.parse(dates[days[size - 1]]) - Date.parse(dates[days[0]])) / 31557600000 : 0, final = equity.at(-1) ?? start, before = []; let bal = start; for (const p of profits) { before.push(bal); bal += p; }
  const line = regression(profits.map((_, i) => i), before.map((b, i) => b + profits[i])), hpr = profits.map((p, i) => 1 + p / before[i]), W = wins.length, L = losses.length, P = 2 * W * L, runs = streaks(closed.map(t => t.profit > 0), profits), z = n > 10 && P > n ? (n * (runs.runs - 0.5) - P) / Math.sqrt(P * (P - n) / (n - 1)) : null;
  const side = k => { const list = closed.filter(t => (t.side || 1) === k); return { n: list.length, win: list.length ? list.filter(t => t.profit > 0).length / list.length : null }; };
  const eq = falls(equity, start), ba = falls(balance, start), best = [...wins].sort((a, b) => b.profit - a.profit), top = k => won > 0 ? sum(best.slice(0, k).map(t => t.profit)) / won : null;
  let half = 0, part = 0; for (const t of best) { half++; part += t.profit; if (part >= won / 2) break; }
  const rs = r ? closed.map(t => t.r).filter(Number.isFinite) : [], gains = closed.map(t => t.gain), ups = closed.map(t => t.up), dips = closed.map(t => t.dip), holds = closed.map(t => t.hold);

  const group = (count, keyOf) => { const out = Array.from({ length: count }, () => ({ n: 0, won: 0, lost: 0 })); for (const t of closed) { const g = out[keyOf(t)]; if (!g) continue; g.n++; if (t.profit > 0) g.won += t.profit; else g.lost += t.profit; } return out; };
  const when = t => new Date(dates[t.entryDay] + 'T00:00:00Z'), months = new Map();
  days.forEach((d, i) => { const key = dates[d].slice(0, 7), m = months.get(key) || { from: i ? equity[i - 1] : start }; m.to = equity[i]; months.set(key, m); });

  const detect = tally(record, day), settled = record.triggers.filter(x => x.day <= day && x.known <= day && x.hit !== null).sort((a, b) => a.known - b.known);
  const reach = settled.filter(x => x.hit).map(x => x.known - x.day);
  const perVersion = versions.map((v, i) => {
    const list = record.triggers.filter(x => x.v === i && x.day <= day), ok = list.filter(x => x.known <= day && x.hit === true).length, bad = list.filter(x => x.known <= day && x.hit === false).length, own = closed.filter(t => t.v === i);
    return { name: v.name, note: v.note || '', from: v.day ? dates[v.day] : null, n: list.length, hit: ok, wrong: bad, wait: list.length - ok - bad, precision: ok + bad ? ok / (ok + bad) : null, old: record.old.filter(x => x.v === i && x.day <= day && x.known <= day).length, trades: own.length, net: sum(own.map(t => t.profit)), r: r && own.length ? mean(own.map(t => t.r)) : null, rounds: rounds[i]?.filter(x => x.day <= day).length || 1 };
  });
  // Hit rate of the last 40 settled triggers: does learning help?
  const recent = settled.map((x, i) => i < 9 ? null : { day: x.known, value: mean(settled.slice(Math.max(0, i - 39), i + 1).map(y => y.hit ? 1 : 0)) }).filter(Boolean);
  return {
    day, date: dates[day], from: days.length ? dates[days[0]] : null, sessions: size,
    money: {
      start, final, net, won, lost, floating: final - (balance.at(-1) ?? start), factor: lost < 0 ? won / -lost : null, expect: n ? net / n : null, expectR: rs.length ? mean(rs) : null, recovery: eq.money > 0 ? net / eq.money : null,
      sharpe: sd > 0 ? mean(daily) / sd * Math.sqrt(252) : null, yearly: years > 0.25 && final > 0 ? (final / start) ** (1 / years) - 1 : null, equity: eq, balance: ba,
      ahpr: n ? mean(hpr) : null, ghpr: n && bal > 0 ? (bal / start) ** (1 / n) : null, z, zp: z === null ? null : 2 * normal(Math.abs(z)) - 1, line: n > 2 ? correlation(profits.map((_, i) => i), before.map((b, i) => b + profits[i])) : null, lineError: line?.error ?? null,
      busy: size ? book.gross.slice(0, size).filter(g => g > 0.001).length / size : null, exposure: size ? mean(book.gross.slice(0, size)) : null
    },
    trades: {
      n, open: all.length - n, skipped: book.skipped || 0, long: side(1), short: side(-1), win: { n: W, share: n ? W / n : null }, loss: { n: L, share: n ? L / n : null },
      best: W ? most(wins.map(t => t.profit)) : null, worst: L ? least(losses.map(t => t.profit)) : null, avgWin: W ? won / W : null, avgLoss: L ? lost / L : null, streaks: runs,
      hold: n ? { least: least(holds), mean: mean(holds), most: most(holds) } : null, payoff: W && L && lost < 0 ? won / W / (-lost / L) : null
    },
    top: {
      top1: top(1), top3: top(3), top10: top(10), without1: n ? net - sum(best.slice(0, 1).map(t => t.profit)) : null, without3: n ? net - sum(best.slice(0, 3).map(t => t.profit)) : null, half: W ? half : null, winners: W,
      most: n ? most(gains) : null, mostR: rs.length ? most(rs) : null, over: rs.length ? [3, 5, 10].map(k => ({ r: k, n: rs.filter(x => x >= k).length })) : null
    },
    detect: { ...detect, reach: median(reach) || null, versions: perVersion, recent: every(recent, 300), rounds: rounds.at(-1)?.filter(x => x.day <= day).map(x => ({ n: x.n, date: dates[Math.min(x.day, dates.length - 1)], day: x.day, params: x.params, note: x.note, score: x.score ?? null, before: x.before ?? null })) || [] },
    links: { up: correlation(gains, ups), dip: correlation(gains, dips), both: correlation(ups, dips) },
    charts: {
      equity: curve(days, equity, balance, start), weekday: group(5, t => when(t).getUTCDay() - 1), month: group(12, t => when(t).getUTCMonth()),
      months: [...months].map(([key, m]) => ({ key, value: m.to / m.from - 1 })), spread: spread(closed, rs.length ? 'R' : '%'), points: some1500(closed).map(t => ({ id: t.id, day: t.entryDay, gain: t.gain, up: t.up, dip: t.dip, hold: t.hold, r: t.r ?? null, profit: t.profit })), pointsOf: n,
      shares: (() => { let part = 0; return every(best.map((t, i) => ({ n: i + 1, share: won > 0 ? (part += t.profit) / won : 0 })), 200); })()
    },
    list: [...all.filter(t => !over(t)).map(t => ({ ...t, open: true })), ...[...closed].reverse()].map(t => ({ id: t.id, side: t.side || 1, tag: t.tag || null, v: versions[t.v ?? 0]?.name || null, signal: t.signalDay, entryDay: t.entryDay, exitDay: t.open ? null : t.exitDay, entry: t.entry, exit: t.open ? null : t.entry * (1 + (t.side || 1) * t.gain), gain: t.open ? null : t.gain, r: t.open ? null : t.r ?? null, profit: t.open ? null : t.profit, now: t.open && priceAt ? (t.side || 1) * (priceAt(t.id, day) / t.entry - 1) : null, hold: t.open ? day - t.entryDay + 1 : t.hold, up: t.open ? null : t.up, dip: t.open ? null : t.dip, why: t.open ? '持有中' : t.reason }))
  };
}
