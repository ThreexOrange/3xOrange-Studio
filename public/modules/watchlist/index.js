import { delta, h, num, price, table } from '/app/ui.js';
import { row } from '/app/presets.js';
import { spark } from '/app/viz.js';
import { symbolCell } from '/app/research.js';

export default {
  title: '股票池', group: '行情', order: 2, icon: 'table', words: /股票池|自选|标的|名单/, desc: '全部股票的涨跌和量能，点一行，其他模块跟着换',
  min: { w: 200, h: 130 }, want: { w: 330, h: 320 }, body: 'flush', defaults: { sort: { key: 'ret20', dir: -1 } },
  page: settings => ({ title: '股票池', modules: { watchlist: { type: 'watchlist', settings }, chart: { type: 'chart' } }, tree: row(['watchlist', 0.36], ['chart', 0.64]) }),
  mount(ctx) {
    const set = ctx.settings, search = h('input.watch-search', { type: 'search', placeholder: '筛选', 'aria-label': '筛选股票', oninput: draw }); let rows = [], view;
    ctx.slot.append(h('span.push'), search);
    const columns = [
      { key: 'id', label: '股票', first: 1, cell: symbolCell },
      { key: 'close', label: '收盘', align: 'right', cell: r => h('span.n', price(r.close)) },
      { key: 'change', label: '当日', align: 'right', cell: r => delta(r.change) },
      { key: 'ret20', label: '20 日', align: 'right', cell: r => delta(r.ret20, 0) },
      { key: 'rv', label: '量能', align: 'right', title: '当日成交额是前 20 日均值的几倍', cell: r => h('span.n', { className: 'n ' + (r.rv >= 1.5 ? 'strong' : 'soft') }, num(r.rv, 1)) },
      { key: 'spark', label: '40 日', sort: false, cell: r => spark(r.spark, { w: 62, h: 18, color: `var(--${r.spark.at(-1) >= r.spark[0] ? 'up' : 'down'})` }) }
    ];
    const chosen = () => String(ctx.link.get('symbol') || '').split('/')[0];
    function draw() {
      const q = search.value.trim().toUpperCase(), list = rows.filter(r => !q || r.id.includes(q) || r.name.toUpperCase().includes(q) || r.sector?.toUpperCase().includes(q));
      if (!view) view = table({ columns, rows: list, sort: set.sort, onSort: sort => ctx.save({ sort }), onRow: r => ctx.link.set('symbol', r.id), selected: chosen(), className: 'watch-table' }); else view.update(list);
      ctx.host.replaceChildren(list.length ? view.el : h('div.empty', h('p', q ? '没有符合的股票' : '这一天没有股票在交易')));
    }
    ctx.live({ load: () => ctx.api.get('watch', { day: ctx.clock.date }), render(d) { const top = ctx.host.scrollTop; rows = d.rows; draw(); ctx.host.scrollTop = top; } });
    ctx.on('symbol', () => view?.select(chosen()));
    return {};
  }
};
