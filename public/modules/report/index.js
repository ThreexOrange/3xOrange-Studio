import { h, menuAt, modal, number, stat, toast } from '/app/ui.js';
import { col, row } from '/app/presets.js';
import { showTradeOf, withStrategy } from '/app/research.js';
import { about, headline, lists, pictures } from './sheet.js';
import { saveCsv, saveHtml } from './export.js';

export default {
  title: '报告', group: '检验', order: 1, icon: 'report', words: /报告|收益|胜率|命中率|怎样算/, desc: '已完成部分的实时报告：资金、交易、盲测命中和利润集中度。右键可以导出成 HTML',
  min: { w: 260, h: 170 }, want: { w: 640, h: 320 }, window: { w: 1180, h: 780 }, body: 'fixed flush', defaults: { risk: 0.5, weight: null, gross: 100, start: null },
  page: settings => ({ title: '报告', modules: { report: { type: 'report', settings }, trades: { type: 'trades' }, chart: { type: 'chart' } }, tree: row(['report', 0.74], [col(['trades', 0.55], ['chart', 0.45]), 0.26]) }),
  mount(ctx) {
    const set = ctx.settings, body = h('div.report'); ctx.host.append(body); let data = null, shape = null;
    const options = () => ({ risk: set.risk / 100, weight: set.weight ? set.weight / 100 : undefined, gross: set.gross / 100, start: set.start || undefined });
    const live = withStrategy(ctx, { area: body, calm: 900, load: id => ctx.api.get('report', { id, day: ctx.clock.date, ...options() }), render(d) { data = d; own.hidden = !changed().length; draw(); } });
    // The list of strategies counts with each one's standard account; a report that does not says so.
    const changed = () => (data.ownBook ? ['start'] : ['start', 'weight', 'gross', ...data.stops ? ['risk'] : []]).filter(k => Math.abs(data.options[k] / data.standard[k] - 1) > 1e-6);
    const own = h('button.pick.report-own', { type: 'button', hidden: true, title: '这张报告用了自己的资金设置，和策略列表里的收益不是一个口径。点开可以改回默认', onclick: () => money() }, '资金已改'); ctx.slot.append(own);
    // A card shows what fits it and nothing has to be scrolled: the figures and the curve always, then
    // a row of pictures, the lists, more pictures. With enough room it is the whole report at once.
    function plan() {
      const w = ctx.host.clientWidth, room = ctx.host.clientHeight, ROW = 178;
      if (w >= 860 && room >= 620) return { wide: true, key: 'wide' };
      const across = Math.max(1, Math.floor((w - 2) / 268)), tall = w >= 860 ? 212 : Math.ceil(5 / Math.max(1, Math.floor((w - 2) / 228))) * 224;
      let rest = room - 12 - (w > 520 ? 64 : 92) - 136, rows = 0, full = false;
      if (rest >= ROW) { rows++; rest -= ROW; } if (rest >= tall) { full = true; rest -= tall; } while (rest >= ROW && rows * across < 10) { rows++; rest -= ROW; }
      return { rows, across, full, key: [rows, across, full, w >= 860].join() };
    }
    function draw() {
      const d = data; if (!d) return; const p = plan(), all = pictures(d, { onPick: p => showTradeOf(ctx, d, p) }), cell = x => h('div', { data: { panel: x.id } }, x.el); let used = all; shape = p.key;
      body.className = 'report' + (p.wide ? ' is-wide' : '') + (ctx.host.clientWidth >= 860 ? ' is-broad' : '');
      if (p.wide) body.replaceChildren(h('p.report-about', about(d).slice(0, 4).map(([k, v], i) => h('span', { title: k }, ['', '', '封存段：', d.version.name + '：'][i] + v))), lists(d), h('div.report-grid', all.map(cell)));
      else {
        used = all.filter(x => x.id === 'equity').concat(all.filter(x => x.id !== 'equity').slice(0, p.rows * p.across)); const rows = Array.from({ length: p.rows }, (_, i) => h('div.report-row', { style: { '--across': p.across } }, used.slice(1 + i * p.across, 1 + (i + 1) * p.across).map(cell)));
        body.replaceChildren(...[h('div.report-line', headline(d).map(([a, b, c, k]) => stat(a, b, c, k))), used[0].el, ...rows.slice(0, 1), p.full && lists(d), ...rows.slice(1)].filter(Boolean));
      }
      for (const x of used) x.draw();
    }
    const watch = new ResizeObserver(() => { if (data && shape !== null && body.isConnected && ctx.host.clientWidth && plan().key !== shape) draw(); }); watch.observe(ctx.host);
    async function money() {
      const box = { start: set.start || data.options.start, risk: set.risk, weight: set.weight || Math.round(data.options.weight * 1000) / 10, gross: set.gross }, line = (label, key, o, note) => h('label.field', h('span', label), number(box[key], { ...o, label, onchange: v => { box[key] = v; } }), note && h('small', note));
      const ok = await modal('资金设置', [line('初始资金', 'start', { min: 100, max: 1e9, step: 1000 }), !data.ownBook && [data.stops && line('每笔风险', 'risk', { min: 0.05, max: 10, step: 0.05, unit: '%' }, '打到止损时亏掉资金的比例'), line('单只上限', 'weight', { min: 0.5, max: 100, step: 1, unit: '%' }), line('总仓位上限', 'gross', { min: 10, max: 400, step: 10, unit: '%' })].filter(Boolean), data.ownBook && h('p.note', '这个策略自带仓位规则，这里只改初始资金。')].flat().filter(Boolean), { actions: [changed().length && { label: '恢复默认', value: 'standard' }, { label: '取消', value: null }, { label: '好', main: true }].filter(Boolean) });
      if (ok) { ctx.save(ok === 'standard' ? { risk: 0.5, weight: null, gross: 100, start: null } : box); live.refresh(); }
    }
    const act = fn => async () => { if (!data) return; try { await fn(ctx, data, options()); } catch (error) { toast(error.message, { kind: 'bad' }); } };
    const items = () => [{ label: '导出为 HTML', icon: 'download', disabled: !data, run: act(saveHtml) }, { label: '导出成交明细 CSV', disabled: !data, run: act(saveCsv) }, '-', { label: '资金设置…', icon: 'gear', disabled: !data, run: money }];
    ctx.host.addEventListener('contextmenu', e => menuAt(e, items()));
    return { menu: items, destroy: () => watch.disconnect() };
  }
};
