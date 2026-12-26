import { change, h, icon } from '/app/ui.js';
import { row } from '/app/presets.js';
import { clock } from '/app/state.js';
import { KINDS, lookOf, mark, MEANS, shortDay } from '/app/signals.js';
import { timeOf, withStrategy } from '/app/research.js';

const ORDER = ['all', 'miss', 'false', 'old', 'hit', 'wait'];
export default {
  title: '案例', group: '策略', order: 5, icon: 'list', words: /案例|误报|漏报|提醒|提前发现/, desc: '命中、误报、漏报和旧版误报逐条列出，点一条图上就跳过去',
  min: { w: 200, h: 150 }, want: { w: 300, h: 320 }, body: 'flush', defaults: { kind: 'all', here: false },
  page: settings => ({ title: '案例', modules: { cases: { type: 'cases', settings }, chart: { type: 'chart' } }, tree: row(['cases', 0.27], ['chart', 0.73]) }),
  mount(ctx) {
    const list = h('div.case-list'), tabs = h('div.case-tabs'), set = ctx.settings, here = h('button.icon-btn.small', { type: 'button', title: '只看图上这只股票', 'aria-label': '只看图上这只股票', 'aria-pressed': String(set.here), onclick: () => { ctx.save({ here: !set.here }); here.setAttribute('aria-pressed', String(set.here)); live.refresh(); } }, icon('chart', 14));
    ctx.host.append(tabs, list); ctx.slot.append(h('span.push'), here);
    const symbol = () => set.here ? String(ctx.link.get('symbol')).split('/')[0] : undefined;
    const live = withStrategy(ctx, { on: ['day', 'symbol'], calm: 500, area: list, load: id => ctx.api.get('cases', { id, day: clock.date, kind: set.kind === 'all' ? undefined : set.kind, symbol: symbol(), limit: 160 }), render });
    ctx.on('symbol', () => { for (const el of list.querySelectorAll('[data-symbol]')) el.setAttribute('aria-current', String(el.dataset.symbol === ctx.link.get('symbol'))); });
    function render(d) {
      const n = d.counts, all = Object.values(n).reduce((a, b) => a + b, 0);
      tabs.replaceChildren(...ORDER.map(k => h('button', { type: 'button', 'aria-pressed': String(set.kind === k), title: MEANS[k] || '全部', onclick: () => { ctx.save({ kind: k }); live.refresh(); } }, k === 'all' ? '全部' : [mark(k, { size: 10 }), KINDS[k]], h('b.n', k === 'all' ? all : n[k]))));
      const at = ctx.link.get('symbol');
      list.replaceChildren(...d.rows.map(r => h('button.case', { type: 'button', data: { symbol: r.id }, 'aria-current': String(r.id === at), title: [MEANS[r.kind], r.rev > 1 && `第 ${r.rev} 轮训练`, r.note].filter(Boolean).join('\n'), onclick: () => go(r) }, mark(lookOf(r), { side: r.side, size: 12 }),
        h('span.case-what', h('b', clock.hidden ? '？' : r.id), ' ', h('small', clock.hidden ? '' : r.name === r.id ? '' : r.name)), h('span.case-result.n', result(r)), h('small.n', shortDay(r.day)), h('small.case-more', more(r, d)))), d.total > d.rows.length ? h('p.note', `只列最近 ${d.rows.length} 条，共 ${d.total} 条`) : d.rows.length ? '' : h('div.empty', h('p', set.here ? '这只股票到研究日期为止还没有。' : '到研究日期为止还没有。')));
    }
    const result = r => r.reach === null || r.reach === undefined ? r.size ? r.size : '' : h('span', { className: r.reach > 0 ? 'up' : 'down', title: '触发后最高到过的幅度' }, change(r.reach, 0));
    const more = (r, d) => r.kind === 'miss' ? `${shortDay(r.known)} 才确认` : r.kind === 'old' ? `${d.names[r.v]} 会误报，${d.names[r.by]} 避开了` : [r.tag, r.kind === 'wait' ? '等待揭晓' : `${shortDay(r.known)} 揭晓${r.cured ? '，后来已改正' : ''}`].filter(Boolean).join('，');
    function go(r) {
      const end = r.end ?? r.known ?? clock.day; ctx.link.set('symbol', r.id);
      ctx.link.set('focus', { symbol: r.id, from: timeOf(r.day), to: timeOf(Math.min(clock.day, Math.max(end, r.day + 20))), at: Date.now() });
    }
    return {};
  }
};
