import { change, h, num, number, pct, stat } from '/app/ui.js';
import { columnChart, figure, lineChart } from '/app/viz.js';
import { withStrategy } from '/app/research.js';

export default {
  title: '破产风险', group: '检验', order: 5, icon: 'fall', words: /破产|回撤|仓位|资金|持有能力/, desc: '把账户经历过的日子换个顺序再走一遍，看会不会撑不住。点进去比较每笔下多大注',
  min: { w: 220, h: 150 }, want: { w: 360, h: 300 }, body: 'fixed', defaults: { risk: 0.5, weight: null, gross: 100, fall: 50, days: 252 },
  mount(ctx) {
    const s = ctx.settings, set = key => v => { ctx.save({ [key]: v }); live.refresh(); };
    const live = withStrategy(ctx, { calm: 1500, load: id => ctx.api.get('ruin', { id, day: ctx.clock.date, risk: s.risk / 100, weight: s.weight ? s.weight / 100 : undefined, gross: s.gross / 100, fall: s.fall / 100, days: s.days }), render });
    function render(d) {
      const r = d.result, line = (name, key, o) => h('label.row.tight', name, number(s[key], { width: '60px', label: name, onchange: set(key), ...o }));
      const bar = ctx.compact ? null : h('div.row.ruin-set', d.stops && [line('每笔风险', 'risk', { min: 0.05, max: 10, step: 0.05, unit: '%' }), line('总仓位上限', 'gross', { min: 10, max: 400, step: 10, unit: '%' })], line('亏掉多少算撑不住', 'fall', { min: 5, max: 95, step: 5, unit: '%' }), line('往后看', 'days', { min: 20, max: 2520, step: 21, unit: '个交易日' }), d.own && h('span.muted', '这个策略自带仓位规则，每笔下多大不能在这里改。'));
      if (!r) { ctx.host.replaceChildren(h('div.fill', bar, h('div.empty', h('p', `账户只走了 ${d.seen} 天，不到 60 天，先不做模拟。`)))); return; }
      const fan = figure(`往后 ${d.days} 天的资金（现在是 100）`, { className: 'grow', note: ctx.compact ? null : '把账户每天的涨跌按五天一段打乱重抽。深色是中间一半的情形，浅色是中间九成。', table: () => ({ head: ['第几天', '最差 5%', '下四分位', '中位', '上四分位', '最好 5%'], rows: r.marks.map((m, i) => [m, ...r.bands.map(b => num(b[i] * 100, 0))]) }) });
      const stats = h('div.stats.ruin-stats', stat(`亏掉 ${s.fall}% 的机会`, pct(r.ruin, r.ruin < 0.1 ? 1 : 0), `${num(r.sims, 0)} 次模拟`, r.ruin > 0.05 ? 'down' : ''), stat('最后还亏钱', pct(r.loss, 0), `${d.days} 天之后`), stat('途中最大回撤', '−' + pct(r.fall[2], 0), `最差 5% 到 −${pct(r.fall[4], 0)}`), stat('最后资金', num(r.final[2] * 100, 0), `${num(r.final[0] * 100, 0)} 至 ${num(r.final[4] * 100, 0)}`));
      const draw = () => lineChart(fan.body, { n: r.marks.length, xLabel: i => `第 ${r.marks[i]} 天`, series: [{ name: '中位', color: 'var(--viz-1)', values: r.bands[2] }], bands: [{ lo: r.bands[0], hi: r.bands[4], color: 'var(--viz-1)', opacity: 0.13 }, { lo: r.bands[1], hi: r.bands[3], color: 'var(--viz-1)', opacity: 0.2 }], refs: r.bands[0].some(v => v < 1.2 * (1 - s.fall / 100)) ? [{ value: 1 - s.fall / 100, label: `亏掉 ${s.fall}%` }] : [], log: true, format: v => num(v * 100, 0), extra: i => [{ value: `${num(r.bands[0][i] * 100, 0)} 至 ${num(r.bands[4][i] * 100, 0)}`, name: '九成情形' }] }, { label: '资金的可能范围，现在是 100' });
      if (ctx.compact) { ctx.host.replaceChildren(h('div.fill', stats, fan.el)); draw(); return; }
      const steps = d.ladder && [['ruin', `亏掉 ${s.fall}% 的机会`, v => pct(v, v > 0 && v < 0.1 ? 1 : 0)], ['fall', '途中最大回撤（中位）', v => pct(v, 0)], ['final', '最后资金（中位，现在是 100）', v => num(v * 100, 0)]].map(([key, title, f]) => ({ key, f, fig: figure(title, { className: 'grow', table: () => ({ head: ['每笔风险', title], rows: d.ladder.map(q => [pct(q.risk, 2), f(q[key])]) }) }) }));
      ctx.host.replaceChildren(h('div.ruin', bar, stats, h('div.ruin-body', h('div.pane', fan.el), steps && h('div.pane.ruin-steps', h('h3', '每笔风险换成…', h('small', '仓位上限照样算')), steps.map(x => x.fig.el))), h('p.note', `只用了到研究日期为止 ${num(d.seen, 0)} 天的账户，平均持仓 ${pct(d.gross, 0)}。没有出现过的更坏情况，这里也模拟不出来。`)));
      draw(); for (const { key, f, fig } of steps || []) columnChart(fig.body, { categories: d.ladder.map(q => pct(q.risk, q.risk < 0.005 ? 2 : 1)), series: [{ name: '', color: 'var(--viz-1)', values: d.ladder.map(q => q[key]) }], labels: true, bare: true, format: f, titleOf: i => `每笔风险 ${pct(d.ladder[i].risk, 2)}`, extra: i => [{ value: change(d.ladder[i].final - 1, 0), name: '最后收益（中位）' }] }, { label: fig.el.querySelector('figcaption').textContent });
    }
    return {};
  }
};
