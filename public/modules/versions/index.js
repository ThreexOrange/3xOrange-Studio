import { change, h, iconButton, modal, num, pct, segmented, signed, tag, toast } from '/app/ui.js';
import { mark, paramText } from '/app/signals.js';
import { dateOf, withStrategy } from '/app/research.js';
import { figure, lineChart } from '/app/viz.js';
import { curves } from './curves.js';

export default {
  title: '版本', group: '策略', order: 3, icon: 'layers', words: /版本|迭代|训练/, desc: '同一个策略的每一版放在一起比：命中、漏报、收益，以及每轮训练改了什么',
  min: { w: 220, h: 150 }, want: { w: 340, h: 340 }, body: 'flush', defaults: { view: 'versions' },
  mount(ctx) {
    const set = ctx.settings; ctx.slot.append(h('span.push'), segmented([{ value: 'versions', label: '版本' }, { value: 'rounds', label: '训练' }], set.view, view => { ctx.save({ view }); live.refresh(); }, '看什么'));
    const live = withStrategy(ctx, { calm: 800, load: id => ctx.api.get('strategy', { id, day: ctx.clock.date }), render });
    function render(d) { ctx.host.replaceChildren(set.view === 'rounds' ? rounds(d) : versions(d)); }
    function versions(d) {
      const c = curves(d), fig = figure('资金（起点 1）', { key: c.key.length > 1 ? c.key : null }), best = key => Math.max(...d.stats.map(s => s[key] ?? -Infinity)), several = d.stats.length > 1;
      const cell = (label, value, top, title) => h('span', { title }, h('small', label), h('b.n', { className: 'n' + (several && top ? ' is-best' : '') }, value));
      const box = h('div.version-list', h('div.version-chart', fig.el), d.versions.map((v, i) => ({ v, i, s: d.stats[i] })).reverse().map(({ v, i, s }) => h('article.version', { className: 'version' + (i === d.now ? ' is-now' : '') },
        h('header', h('b', v.name), i === d.now ? tag('在用', 'accent') : '', h('small', v.from ? `${v.from} 起用` : '全部历史'), h('span.push'), v.own && iconButton('close', '删除这一版', () => remove(d.id, v), { class: 'icon-btn small' })), v.note && h('p', v.note),
        h('div.version-stats', cell('命中', pct(s.precision, 1), s.precision === best('precision')), cell('抓到', pct(s.recall, 0), s.recall === best('recall')), cell('收益', change(s.net, 0), s.net === best('net')), cell('回撤', '−' + pct(s.drawdown, 0), s.drawdown === Math.min(...d.stats.map(x => x.drawdown)))),
        h('p.version-marks', h('span', { title: '命中' }, mark('hit', { size: 10 }), s.hit), h('span', { title: '误报' }, mark('false', { size: 10 }), s.wrong), h('span', { title: '漏报' }, mark('miss', { size: 10 }), s.miss), s.wait ? h('span', { title: '等待揭晓' }, mark('wait', { size: 10 }), s.wait) : '', h('span', `${s.trades} 笔交易`)))));
      queueMicrotask(() => lineChart(fig.body, c.spec, { height: 110, label: '各版本的资金' }));
      return box;
    }
    function rounds(d) {
      const v = d.versions[d.now], spec = id => d.params.find(p => p.id === id) || { name: id }, text = (id, x) => paramText(spec(id), x), last = d.rounds, own = d.legend?.train;
      if (!v.every && !own) return h('div.empty', h('p', `${v.name} 用固定参数，不会自动训练。在“规则”里选一个重新训练的间隔，保存成新版本就行。`));
      return h('div.version-list', h('p.note.version-intro', own ? `${own}到现在训练了 ${last.length} 轮。` : `每 ${v.every} 个交易日，用当天已经揭晓的结果在 ${d.sets} 组参数里重选一次，第二天起生效。到现在检查了 ${d.checks} 次，换了 ${last.length - 1} 次。${d.next !== null && d.next !== undefined ? `下次在 ${dateOf(d.next)}。` : ''}`), [...last].reverse().map((r, k) => { const old = last[last.length - 2 - k];
        return h('article.version', { className: 'version' + (k ? '' : ' is-now') }, h('header', h('b', `第 ${r.n} 轮`), h('small', r.day ? `${dateOf(r.day)} 起` : '开始'), h('span.push'), r.result && h('small', { title: `用它做的 ${r.result.n} 次预测里猜对的，和基准相比` }, `猜对 ${pct(r.result.right, 1)}（${signed((r.result.right - r.result.base) * 100, 1)}）`), r.before !== null && r.score !== null && h('small', { title: '当时已揭晓结果上的综合得分：换之前 → 换之后' }, `得分 ${num(r.before, 3)} → ${num(r.score, 3)}`)),
          own ? h('p', r.note) : [h('p', old ? Object.keys(r.params).filter(q => r.params[q] !== old.params[q]).map(q => `${spec(q).name} ${text(q, old.params[q])} → ${text(q, r.params[q])}`).join('，') : Object.entries(r.params).map(([q, x]) => `${spec(q).name} ${text(q, x)}`).join('，')), r.note && h('p.muted', r.note)]); }));
    }
    async function remove(id, v) { if (!await modal(`删除 ${v.name}`, h('p.note', '它算过的结果会留在实验登记里，删除也会记一笔。'), { actions: [{ label: '取消', value: null }, { label: '删除', main: true }] })) return; try { await ctx.api.post('strategy/remove', { id, name: v.name }); ctx.notice.send('strategies'); ctx.notice.send('journal'); toast(`${v.name} 已删除`); } catch (error) { toast(error.message, { kind: 'bad' }); } }
    return {};
  }
};
