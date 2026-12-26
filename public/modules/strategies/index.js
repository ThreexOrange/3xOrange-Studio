import { studio } from '/app/state.js';
import { change, dash, h, icon, iconButton, num, pct, tone } from '/app/ui.js';
import { spark } from '/app/viz.js';
import { createAndEdit, edit } from '/app/scripts.js';
import { focusOn, mark, onChart, putOn, run, STATES, takeOff } from '/app/signals.js';

export default {
  title: '策略', group: '策略', order: 1, icon: 'wave', words: /策略/, desc: '全部策略一览：点一行切换到它，点眼睛放到图上，点箭头进去单独研究',
  min: { w: 220, h: 140 }, want: { w: 320, h: 300 }, body: 'flush',
  mount(ctx) {
    const rows = new Map(), body = h('tbody'), rest = h('p.note.strategy-rest'), { link } = ctx; let turn = 0;
    ctx.host.append(h('table.grid-table.strategy-table', h('thead', h('tr', h('th', '策略'), h('th.right.more', '触发'), h('th.right', { title: '已经揭晓的触发里，真的走出来的比例' }, '命中'), h('th.right', { title: '真正走出来的行情里，事先触发过的比例' }, '抓到'), h('th.right.more', { title: '已经卖出的' }, '交易'), h('th.right.more', { title: '总盈利 ÷ 总亏损' }, '利润因子'), h('th.right.more', { title: '从最高净值掉下来最多的一次' }, '最大回撤'), h('th.right', { title: '到研究日期为止，含还拿着的仓位' }, '收益'), h('th.more', '净值'), h('th'))), body), rest);
    ctx.slot.append(h('span.push'), h('button.btn.small', { type: 'button', title: '自己写一个策略', onclick: () => void createAndEdit(ctx, 'strategy') }, icon('plus', 12), '新建策略'));
    const open = id => ctx.enter('strategy', { settings: { id } });
    function draw() {
      const all = studio.dataset.strategies, shown = onChart(link), now = link.get('strategy'), listed = all.filter(x => x.state !== 'other'), out = listed.filter(x => x.state === 'missing');
      body.replaceChildren(...listed.filter(x => !out.includes(x)).map(x => {
        const b = rows.get(x.id), on = shown.includes(x.id), ready = b?.state === 'ready', cell = (v, kind = '') => h('td.right.n', { className: 'right n ' + kind }, ready ? v : ''), go = x.state === 'broken' ? h('button.btn.small', { type: 'button', onclick: () => edit(ctx, x.id) }, '改代码') : x.state === 'locked' && !ready && h('button.btn.small', { type: 'button', onclick: () => pick(x) }, '运行');
        return h('tr', { tabIndex: 0, data: { key: x.id }, 'aria-selected': String(x.id === now), title: ready ? `${x.idea}\n到研究日期为止触发 ${b.n} 次` : x.idea, onclick: e => { if (!e.target.closest('button')) pick(x); }, ondblclick: () => open(x.id), onkeydown: e => { if (e.target === e.currentTarget && e.key === 'Enter') pick(x); } },
          h('td', h('span.strategy-name', iconButton(on ? 'eye' : 'hide', on ? '从图上拿掉' : '放到图上', async () => { if (on) takeOff(link, x.id); else if (await run(x.id)) putOn(link, x.id); }, { class: 'icon-btn tiny' + (on ? ' is-on' : '') }), h('span.symbol', h('span', h('b', x.id), ' ', x.name), h('small', b?.today && ready ? h('span.strategy-today', { title: `今天有 ${b.today} 只股票触发` }, mark('wait', { size: 9 }), b.today, ' ') : '', x.state === 'broken' ? h('span.down', { title: x.busy?.text }, STATES.broken) : b?.state === 'broken' ? h('span.down', { title: b.busy?.text }, STATES.broken) : x.state === 'locked' && !ready ? STATES.locked : b?.state === 'busy' ? b.busy?.text || STATES.busy : ready ? `${b.version}${b.rounds ? ` 第 ${b.round} 轮` : ''}` : x.now)))),
          cell(num(b?.n, 0), 'more'), cell(pct(b?.precision, 0)), cell(pct(b?.recall, 0)), cell(num(b?.trades, 0), 'more'), cell(num(b?.factor, 2), 'more'), cell(b?.drawdown ? '−' + pct(b.drawdown, 0) : dash, 'more'), go ? h('td.right', go) : cell(change(b?.net, 0), tone(b?.net)), h('td.more', ready ? spark(b.curve, { w: 150, h: 24, base: 1 }) : ''),
          h('td', h('span.strategy-go', x.script && iconButton('edit', `修改 ${x.name} 的代码`, () => edit(ctx, x.id), { class: 'icon-btn small strategy-edit' }), iconButton('next', `点开 ${x.name}，单独研究`, () => open(x.id), { class: 'icon-btn small' }))));
      }));
      rest.replaceChildren(...(out.length ? [icon('lock', 12), ` ${out.map(x => x.id).join('、')} 用不了：${[...new Set(out.map(x => STATES[x.state]))].join('；')}`] : []));
    }
    async function pick(x) { if (x.state === 'broken') return edit(ctx, x.id); if (x.state === 'locked' && rows.get(x.id)?.state !== 'ready' && !await run(x.id)) return; if (onChart(link).includes(x.id)) focusOn(link, x.id); else link.set('strategy', x.id); }
    // The first look fills in one by one; afterwards everything is worked out and comes in one go.
    let busy = false, again = false;
    async function load() {
      if (busy) { again = true; return; } busy = true; const mine = ++turn;
      try {
        do {
          again = false; const all = studio.dataset.strategies.filter(x => ['ready', 'busy'].includes(x.state) && rows.get(x.id)?.state !== 'broken'), known = all.filter(x => rows.get(x.id)?.state === 'ready'), fresh = all.filter(x => !known.includes(x));
          for (const ids of [known.map(x => x.id), ...fresh.map(x => [x.id])]) if (ids.length) { const d = await ctx.api.get('briefs', { ids: ids.join(), day: ctx.clock.date }); if (mine !== turn && !busy) return; for (const r of d.rows) rows.set(r.id, r); draw(); if (again) break; }
        } while (again);
      } catch (error) { if (!error.status) console.error(error); } finally { busy = false; }
    }
    draw(); void load(); requestAnimationFrame(() => body.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }));
    ctx.on('day', load); ctx.on(['strategy', 'pins'], draw); ctx.on('strategies', () => { rows.clear(); setTimeout(() => { draw(); void load(); }, 60); }); ctx.cleanup(ctx.news.on('strategy', () => void load()));
    return {};
  }
};
