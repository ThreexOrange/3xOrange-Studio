import { rng, quantile } from './math.mjs';
import { barAt } from './market.mjs';

// Daily marked-to-market account. Each trade risks the same share of current equity,
// capped by position size and by total exposure; trades that do not fit are skipped and counted.
// Of those that start on the same day the ones with the highest `rank` come first. A short
// (side -1) ties up its entry value and gains when the price falls.
export function account(market, trades, { risk = 0.005, maxWeight = 0.2, maxGross = 1, start = 100000 } = {}) {
  const list = trades.filter(t => t.status === 'closed' || t.status === 'open').sort((a, b) => a.entryDay - b.entryDay || (b.rank || 0) - (a.rank || 0) || (a.id < b.id ? -1 : 1));
  if (!list.length) return { days: [], equity: [], balance: [], drawdown: [], gross: [], book: [], taken: 0, skipped: 0, maxDrawdown: 0, final: start, start };
  const first = list[0].entryDay, last = list.reduce((d, t) => Math.max(d, t.exitDay), 0);
  const byDay = new Map();
  for (const t of list) { if (!byDay.has(t.entryDay)) byDay.set(t.entryDay, []); byDay.get(t.entryDay).push(t); }
  let cash = start, held = [], peak = start, worst = 0, skipped = 0, equityNow = start, balance = start;
  const out = { days: [], equity: [], balance: [], drawdown: [], gross: [] }, book = [];
  const price = (p, d) => { const s = market.byId.get(p.id), k = barAt(s, d, 400); return k >= 0 ? s.c[k] : p.entry; };
  const worth = (p, at) => p.entry + (p.side || 1) * (at - p.entry);
  for (let d = first; d <= last; d++) {
    let exposure = held.reduce((sum, p) => sum + p.shares * p.left * worth(p, price(p, d - 1)), 0);
    for (const t of byDay.get(d) || []) {
      const wanted = Math.min(t.risk > 0 ? risk * equityNow / t.risk * t.entry : Infinity, maxWeight * equityNow);
      if (exposure + wanted > maxGross * equityNow || wanted <= 0) { skipped++; continue; }
      const shares = wanted / t.entry, p = { ...t, shares, left: 1, queue: [...t.fills], profit: 0, amount: wanted };
      cash -= wanted; exposure += wanted; book.push(p); held.push(p);
    }
    for (const p of held) while (p.queue.length && p.queue[0].day === d) { const x = p.queue.shift(), gain = p.shares * x.part * (worth(p, x.price) - p.entry); cash += p.shares * x.part * p.entry + gain; balance += gain; p.profit += gain; p.left = Math.max(0, p.left - x.part); }
    held = held.filter(p => p.left > 1e-9);
    const gross = held.reduce((sum, p) => sum + p.shares * p.left * worth(p, price(p, d)), 0);
    equityNow = cash + gross;
    peak = Math.max(peak, equityNow);
    const dd = 1 - equityNow / peak;
    worst = Math.max(worst, dd);
    out.days.push(d); out.equity.push(equityNow); out.balance.push(balance); out.drawdown.push(-dd); out.gross.push(gross / equityNow);
  }
  return { ...out, book: book.map(({ queue, left, ...p }) => p), taken: book.length, skipped, maxDrawdown: worst, final: equityNow, start };
}

// What else could have happened: the same pay-offs in another order, drawn in runs of five
// because losing streaks cluster. "Ruin" is a chosen loss level, not bankruptcy.
export function ruin(rs, { risk = 0.005, trades = 200, sims = 2000, floor = 0.5, run = 5, seed = 3 } = {}) {
  if (rs.length < 5) return null;
  const random = rng(seed), marks = Array.from({ length: 41 }, (_, i) => Math.round(i * trades / 40)), paths = marks.map(() => []);
  let ruined = 0; const finals = [], falls = [];
  for (let k = 0; k < sims; k++) {
    let eq = 1, top = 1, fall = 0, dead = false, at = 0, m = 0;
    for (let i = 0; i <= trades; i++) {
      if (i === marks[m]) { paths[m].push(eq); m++; }
      if (i === trades) break;
      if (i % run === 0) at = random.int(rs.length);
      eq *= Math.max(0, 1 + risk * rs[(at + i % run) % rs.length]);
      top = Math.max(top, eq); fall = Math.max(fall, 1 - eq / top);
      if (eq <= floor) dead = true;
    }
    if (dead) ruined++;
    finals.push(eq); falls.push(fall);
  }
  const q = [0.05, 0.25, 0.5, 0.75, 0.95];
  return { risk, trades, floor, sims, ruin: ruined / sims, marks, bands: q.map(p => paths.map(v => quantile(v, p))), final: q.map(p => quantile(finals, p)), fall: q.map(p => quantile(falls, p)), loss: finals.filter(x => x < 1).length / sims };
}
