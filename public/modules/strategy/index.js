import { strategyOf } from '/app/state.js';
import { col, row } from '/app/presets.js';
import { change, h, num, pct, stat, tone } from '/app/ui.js';
import { goalText, mark } from '/app/signals.js';
import { withStrategy } from '/app/research.js';
import { figure, lineChart } from '/app/viz.js';
import { curves } from '/modules/versions/curves.js';

export default {
  title: '单个策略', group: '策略', order: 2, icon: 'star', desc: '一个策略的现状：版本、命中和误报、收益。点标题进去做更新和迭代',
  min: { w: 220, h: 150 }, want: { w: 340, h: 300 }, defaults: { id: null },
  // Opened on its own, a strategy brings along everything needed to work on it.
  page: ({ id }, link) => { const x = strategyOf(id || link.get('strategy')); return x && { title: `${x.id} ${x.name}`, link: { strategy: x.id, pins: [] }, key: x.script && 'strategy-code',
    modules: { versions: { type: 'versions' }, rules: { type: 'rules' }, chart: { type: 'chart' }, report: { type: 'report' }, cases: { type: 'cases' }, ...(x.script && { editor: { type: 'editor', settings: { id: x.id } } }) },
    tree: x.script ? row([col(['versions', 0.46], ['rules', 0.54]), 0.2], [col(['chart', 0.6], ['report', 0.4]), 0.46], [col(['editor', 0.66], ['cases', 0.34]), 0.34]) : row([col(['versions', 0.46], ['rules', 0.54]), 0.23], [col(['chart', 0.6], ['report', 0.4]), 0.54], [col(['cases', 1]), 0.23]) }; },
  mount(ctx) {
    if (ctx.settings.id && ctx.link.get('strategy') !== ctx.settings.id) { const own = ctx.link.get; ctx.link.get = key => key === 'strategy' ? ctx.settings.id : own(key); }
    const live = withStrategy(ctx, { calm: 800, load: id => ctx.api.get('strategy', { id, day: ctx.clock.date }), render });
    ctx.slot.addEventListener('click', e => { if (e.target.closest('.strategy-pick') && ctx.settings.id) e.stopPropagation(); }, true);
    function render(d) {
      const v = d.stats[d.now], fig = figure('各版本的资金（起点 1）', { className: 'grow', key: d.stats.length > 1 ? curves(d).key : null });
      ctx.host.replaceChildren(h('div.fill', h('p.note', `${d.versions[d.now].name}：${goalText(d.versions[d.now].goal, d.legend)}`),
        h('div.stats', stat('命中', pct(d.tally.precision, 0), h('span', mark('hit', { size: 9 }), ` ${d.tally.hit}　`, mark('false', { size: 9 }), ` ${d.tally.wrong}`)), stat('抓到', pct(d.tally.recall, 0), h('span', mark('miss', { size: 9 }), ` 漏了 ${d.tally.miss}`)), stat('收益', change(v.net, 0), `${v.trades} 笔`, tone(v.net)), stat('最大回撤', '−' + pct(v.drawdown, 0), v.factor === null ? '' : `利润因子 ${num(v.factor, 2)}`)), fig.el));
      lineChart(fig.body, curves(d).spec, { label: '各版本的资金' });
    }
    return { show(s) { if (s.id) { ctx.save({ id: s.id }); live.refresh(); } } };
  }
};
