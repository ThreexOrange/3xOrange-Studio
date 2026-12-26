// Pieces the modules share: names, tags and the way they pick up the current strategy.
import { clock, strategyOf, studio } from './state.js';
import { h, icon, menu, price } from './ui.js';
import { run, STATES } from './signals.js';
import { edit } from './scripts.js';

export const symbolCell = r => h('span.symbol', h('b', r.id), h('small', r.name === r.id ? r.sector || '' : r.name));
export const dateOf = day => studio.dataset.dates[day] || '—';
export const timeOf = day => Date.parse(dateOf(day)) / 1000;

// What each data code means.
export const SOURCES = { K: ['日线价格和成交', '涨跌、量能、波动'], W: ['行业', '同行业之间比较'] };

// Every module about a strategy starts the same way: take the one its group is on, say plainly
// what stands in the way when there is nothing to show, and keep the name in its head.
function gate(ctx, area, again) {
  const id = ctx.link.get('strategy'), x = strategyOf(id), say = (text, ...more) => { area.replaceChildren(h('div.empty', h('p', text), more)); return null; };
  ctx.slot.querySelector('.strategy-pick')?.remove();
  if (!ctx.paged) ctx.slot.prepend(h('button.pick.strategy-pick', { type: 'button', title: '换一个策略', onclick: e => menu(e.currentTarget, studio.dataset.strategies.filter(s => ['ready', 'locked', 'busy'].includes(s.state)).map(s => ({ label: `${s.id} ${s.name}`, checked: s.id === id, run: async () => { if (await run(s.id)) ctx.link.set('strategy', s.id); } }))) }, h('span', x ? `${x.id} ${x.name}` : '选一个策略'), icon('down', 11)));
  if (!x) return say('还没有选策略。', h('button.btn', { type: 'button', onclick: () => ctx.open('strategies') }, '去选一个'));
  if (x.state === 'locked') return say(STATES.locked + '。', h('button.btn.cta', { type: 'button', onclick: async () => { if (await run(id)) again(); } }, '运行'));
  if (x.state === 'other') return say(`${x.id} ${x.name}不在“${studio.dataset.name}”上检验。换一个策略，或者在左上角换一份数据。`);
  if (x.state === 'broken') return say(x.busy?.text || STATES.broken, h('button.btn', { type: 'button', onclick: () => edit(ctx, x.id) }, '改代码'));
  if (x.state !== 'ready' && x.state !== 'busy') return say(STATES[x.state] + '，结论写“缺数据”。');
  return x;
}
export function withStrategy(ctx, { load, render, on = ['day'], calm = 0, area = ctx.host }) {
  const live = ctx.live({ on: ['strategy', 'strategies', ...on], calm, area, async load() { const x = gate(ctx, area, () => live.refresh()); return x && { x, data: await load(x.id) }; }, render(d) { if (d) render(d.data, d.x); } });
  ctx.cleanup(ctx.news.on('strategy', () => live.refresh()));
  return live;
}
// One trade of a report, found again by stock and first day.
export function showTradeOf(ctx, d, p) {
  const t = d.list.find(x => x.id === p.id && x.entryDay === p.day), sell = t?.side === -1; ctx.link.set('symbol', p.id);
  ctx.link.set('focus', { symbol: p.id, from: timeOf(p.day), to: timeOf(t?.exitDay ?? Math.min(clock.day, p.day + 40)), at: Date.now(), marks: t ? [{ time: timeOf(t.entryDay), side: sell ? 'sell' : 'buy', text: (sell ? '卖空 ' : '买 ') + price(t.entry) }, ...(t.exitDay === null ? [] : [{ time: timeOf(t.exitDay), side: sell ? 'buy' : 'sell', text: (sell ? '买回 ' : '卖 ') + price(t.exit) }])] : [] });
}
