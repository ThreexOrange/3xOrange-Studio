import { change, h, signed, table, tone } from '/app/ui.js';
import { row } from '/app/presets.js';
import { shortDay } from '/app/signals.js';
import { showTradeOf, withStrategy } from '/app/research.js';

export default {
  title: '成交明细', group: '检验', order: 2, icon: 'receipt', words: /成交|交易明细/, desc: '每一笔买卖，点一行图上就跳过去',
  min: { w: 220, h: 140 }, want: { w: 340, h: 320 }, body: 'flush',
  page: settings => ({ title: '成交明细', modules: { trades: { type: 'trades', settings }, chart: { type: 'chart' } }, tree: row(['trades', 0.3], ['chart', 0.7]) }),
  mount(ctx) {
    let sort = { key: 'day', dir: -1 };
    withStrategy(ctx, { calm: 900, load: id => ctx.api.get('report', { id, day: ctx.clock.date }), render(d) {
      if (!d.list.length) { ctx.host.replaceChildren(h('div.empty', h('p', '到研究日期为止还没有成交。'))); return; }
      const r = d.list.some(t => t.r !== null), top = ctx.host.scrollTop;
      ctx.host.replaceChildren(table({ rows: d.list.map((t, i) => ({ ...t, i })), key: t => t.i, sort, onSort: o => { sort = o; }, onRow: t => showTradeOf(ctx, d, { id: t.id, day: t.entryDay }), columns: [
        { key: 'id', label: '股票', first: 1, cell: t => h('span.symbol', { title: t.why }, h('b', t.id), h('small', `${t.v || ''} ${t.exitDay === null ? '还拿着' : t.why || ''}`)) }, { key: 'day', label: '买入', value: t => t.entryDay, cell: t => h('span.n', { title: t.exitDay === null ? '' : `${shortDay(t.exitDay)} 卖出` }, shortDay(t.entryDay)) },
        { key: 'hold', label: '天数', align: 'right', cell: t => h('span.n', t.hold) }, { key: 'gain', label: '涨跌', align: 'right', value: t => t.gain ?? t.now, cell: t => h('span.n', { className: 'n ' + (t.gain === null ? 'muted' : tone(t.gain)), title: t.gain === null ? '还拿着，按研究日期收盘价算' : null }, change(t.gain ?? t.now, 0)) }, r && { key: 'r', label: 'R', align: 'right', cell: t => h('span.n', t.r === null ? '' : signed(t.r, 1)) }].filter(Boolean) }).el, d.total > d.list.length ? h('p.note', { style: { padding: '8px 10px' } }, `只列最近 ${d.list.length} 笔，共 ${d.total} 笔。导出成交明细可以拿到全部。`) : '');
      ctx.host.scrollTop = top;
    } });
    return {};
  }
};
