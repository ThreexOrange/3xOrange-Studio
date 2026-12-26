// Words and small pieces that every view of a strategy shares, so that a hit looks and reads the
// same on the chart, in the list of cases and in the report.
import { api, clock, notice, strategyOf } from './state.js';
import { h, modal, s, toast } from './ui.js';

export const KINDS = { wait: '触发', hit: '命中', false: '误报', miss: '漏报', old: '旧版误报' };
export const MEANS = { wait: '已经触发，结果还没揭晓', hit: '触发之后真的走出来了', false: '触发了，但没有走出来', miss: '没有触发，行情却走出来了', old: '以前的版本在这里误报，现在的版本不再触发' };
const LOOK = { wait: ['up', 'var(--accent)', 1], hit: ['up', 'var(--up)', 1], false: ['up', 'var(--down)', 0], cured: ['cross', 'var(--down)', 0], miss: ['diamond', 'var(--viz-1)', 0], old: ['cross', 'var(--ink3)', 0] };
export const lookOf = m => m.kind === 'false' && m.cured ? 'cured' : m.kind;
export function mark(look, { side = 1, size = 11 } = {}) {
  const [form, color, solid] = LOOK[look], d = form === 'cross' ? 'M2.500 2.500l7 7M9.500 2.500l-7 7' : form === 'diamond' ? 'M6 1.300 10.700 6 6 10.700 1.300 6Z' : side === -1 ? 'M6 10.500 1.300 2.300h9.400Z' : 'M6 1.500l4.700 8.200H1.300Z';
  return s('svg', { viewBox: '0 0 12 12', width: size, height: size, 'aria-hidden': 'true', class: 'mark' }, s('path', { d, fill: solid ? color : 'none', stroke: color, 'stroke-width': form === 'cross' ? 1.9 : 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
}

// A setting as it is written: some are a choice between words, most are a number with a unit.
export const paramText = (p, v) => p.options ? p.options[v] ?? v : `${v}${!p.unit || p.unit === '%' ? '' : ' '}${p.unit || ''}`;

// What a strategy says will happen, in words, with the numbers of its goal filled in.
const fill = (text, goal) => text.replace(/\{(\w+)\}/g, (_, k) => goal?.[k] ?? '—');
export const goalText = (goal, legend) => fill(legend?.goal || '{days} 个交易日内最高涨到买入价的 {times} 倍', goal);
export const missText = (goal, legend) => fill(legend?.miss || '{days} 个交易日内从低点涨到 {times} 倍', goal);
export const dayText = day => clock.hidden ? `第 ${day + 1} 天` : clock.dates[day] || '—';
export const shortDay = day => clock.hidden ? `第 ${day + 1} 天` : (clock.dates[day] || '—').slice(clock.dates[day]?.slice(0, 4) === clock.date?.slice(0, 4) ? 5 : 2);

// On real data nothing is computed behind anybody's back: running a strategy is a trial on record.
export async function run(id) {
  const x = strategyOf(id); if (!x) return false;
  if (x.state === 'ready') return true;
  if (x.state !== 'locked') { toast(STATES[x.state] || '这个策略现在用不了'); return false; }
  const ok = await modal(`运行 ${x.id} ${x.name}`, h('p.note', '会在这个数据集上计算全部版本，并在记录里登记一次试验。封存段不会参与。'), { actions: [{ label: '取消', value: null }, { label: '运行', main: true }] });
  if (!ok) return false;
  try { await api.post('strategy/run', { id }); x.state = 'ready'; notice.send('strategies'); notice.send('journal'); return true; }
  catch (error) { toast(error.message, { kind: 'bad' }); return false; }
}
export const STATES = { ready: '', locked: '还没有在这个数据集上运行', missing: '这个数据集缺少它需要的数据', other: '不用在这个数据集上', busy: '正在计算', broken: '代码有错误' };
// What the charts of a link group show: the current strategy and the ones that were kept there.
const usable = id => ['ready', 'busy', 'locked', 'broken'].includes(strategyOf(id)?.state);
export const onChart = link => [...new Set([link.get('strategy'), ...(link.get('pins') || [])])].filter(id => id && usable(id));
// Among several on the chart another one becomes the current one; none of them disappears.
export const focusOn = (link, id) => { const all = onChart(link); if (all.length > 1) link.set('pins', all); link.set('strategy', id); };
export const putOn = (link, id) => link.get('strategy') ? link.set('pins', [...new Set([...(link.get('pins') || []), id])]) : link.set('strategy', id);
export function takeOff(link, id) { const left = onChart(link).filter(x => x !== id); link.set('pins', (link.get('pins') || []).filter(x => x !== id)); if (link.get('strategy') === id) link.set('strategy', left[0] || null); }
