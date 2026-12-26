import { createChart, formatPrice } from '/chart/chart-view.js';
import { api, clock, studio, find, store } from '/app/state.js';
import { change, h, icon, iconButton, popup, tone, toast } from '/app/ui.js';
import { createAndEdit, drawnOn, edit, hasInputs, inputs, scriptOf, scriptsOf, show as showIndicator } from '/app/scripts.js';
import { KINDS, dayText, focusOn, goalText, lookOf, mark, missText, onChart, putOn, run, shortDay, STATES, takeOff } from '/app/signals.js';
import { createReplay } from './replay.js';

const DAY = 86400, timeOf = day => Date.parse(clock.dates[day] + 'T00:00:00Z') / 1000;

export default {
  title: '图表', group: '行情', order: 1, icon: 'chart', words: /K ?线|图表|走势|形态|回放/, desc: 'K 线、指标和画线；策略的触发、误报、漏报直接标在图上，可以逐根回放',
  min: { w: 280, h: 200 }, want: { w: 640, h: 420 }, bare: true, body: 'flush fixed', defaults: { interval: '1d', trades: true, off: [] },
  mount(ctx) {
    const root = h('div.chart-fill'), bar = h('div.chart-slot'); ctx.slot.append(bar); ctx.host.classList.add('chart-host'); ctx.host.append(root);
    const set = ctx.settings; let answer = null, at = null, busy = false, again = false, loaded = -1;
    const chart = createChart(root, {
      storage: store.area(`mod:${ctx.id}:chart:`, 'chart:'), drawings: store.area('draw:'), lang: () => 'zh', search: find, scope: () => studio.dataset.id + ':', bar,
      symbol: ctx.link.get('symbol'), interval: set.interval, timeOf, marks: { text: label, tell },
      load: async q => { const day = clock.picking ? clock.limit : clock.day, next = await api.get('candles', { ...q, day: clock.dates[day] }); loaded = day; return next; },
      overlay: (id, q) => api.get('overlay', { ...q, id, day: clock.date }),
      overlays: studio.overlays,
      onSymbol: s => ctx.link.set('symbol', s), onInterval: interval => { ctx.save({ interval }); clock.unit = interval; }, onHover: x => { at = x; head(); }, onReady: next => { if (next.bars[0]?.length > 6 && !store.get('flow:' + ctx.id)) { store.set('flow:' + ctx.id, true); chart.offer('flow'); } void signals(); }
    });
    clock.unit = set.interval;

    // ---------- toolbar ----------
    const actions = bar.querySelector('[data-chart-actions]'), button = (name, text, title, onclick) => h('button.chart-action', { type: 'button', title, 'aria-label': title, onclick }, icon(name, 15), h('span', text));
    const plan = button('wave', '策略', '图上显示哪些策略', e => choose(e.currentTarget)), play = button('replay', '回放', '从过去某一天逐根往后走', () => replay.toggle()), pen = button('edit', '画线', '画线工具', () => rail(!railOn));
    actions.querySelector('.chart-action').prepend(icon('chart', 15)); actions.append(plan, play, pen, iconButton('camera', '保存图片', save, { class: 'icon-btn small chart-shot' }));
    let railOn = false; const rail = on => { railOn = on; chart.rail(on); pen.setAttribute('aria-pressed', String(on)); ctx.area.setItem('rail', on); }; rail(ctx.area.getItem('rail') ?? !ctx.compact);
    const reload = async whole => { chart.hidden = clock.hidden; if (whole) await chart.refresh(0); else await refresh(); };
    // The trading day a bar ends on, as far as research may look.
    const dayAt = time => { const all = chart.bars, i = all.findIndex(b => b.time === time); if (i < 0) return null; const next = all[i + 1], end = next ? next.time : Infinity, day = clock.find(new Date(end === Infinity ? 8e12 : (end - 1) * 1000).toISOString().slice(0, 10)); return Math.max(0, Math.min(clock.limit, timeOf(day) >= end ? day - 1 : day)); };
    const replay = createReplay({ ctx, chart, reload, dayAt }); ctx.host.append(replay.el);

    // ---------- what the strategies say ----------
    let ask = 0, drawn = [];
    async function signals() {
      const ids = onChart(ctx.link), mineToo = [...drawnOn(ctx.link), ...ids.filter(scriptOf)], symbol = String(ctx.link.get('symbol') || ''), day = clock.day, mine = ++ask;
      if (!ids.length && !mineToo.length || clock.picking) { answer = null; drawn = []; paint(); return; }
      // Code written here draws on every interval, and on a ratio of two stocks as well.
      const draws = Promise.all(mineToo.map(id => api.get('script/draw', { id, symbol, interval: chart.interval, day: clock.dates[day] }).then(drawing => ({ id, drawing }), () => null)));
      try { const next = !ids.length || symbol.includes('/') ? null : await api.get('signals', { ids: ids.join(), symbol, day: clock.dates[day] }), pictures = (await draws).filter(Boolean); if (mine !== ask) return; if (next) next.symbol = symbol; const old = answer; answer = next; drawn = pictures; paint(); if (next) tellNews(old, next); }
      catch (error) { if (mine === ask) { answer = null; drawn = (await draws).filter(Boolean); paint(); } if (!error.status) console.error(error); }
    }
    const list = () => answer ? onChart(ctx.link).map(id => answer.strategies[id]).filter(Boolean) : [];
    function paint() {
      chart.scripts.set(drawn.filter(x => !set.off.includes(x.id) && !x.drawing.problem));
      const show = list().filter(x => x.state === 'ready' && !set.off.includes(x.id)), many = show.length > 1;
      chart.marks.set(show.map(x => ({ ...x, many, marks: x.marks.filter(m => m.day <= clock.day), trades: x.trades.filter(t => t.entryDay <= clock.day) }))); chart.marks.trades(set.trades); head();
    }
    function label(m, x) { const text = m.kind === 'old' || m.kind === 'false' && m.cured && x.names.length > 1 ? `${x.names[m.v]} 误报` : KINDS[m.kind]; return x.many ? `${x.id} ${text}` : text; }
    function tell(m, x, trade) {
      const who = `${x.id} ${x.name} ${x.names[m.v ?? 0] ?? x.version}`, goal = goalText(x.goal, x.legend);
      const result = trade ? trade.exitDay === null ? `买入 ${formatPrice(trade.entry)}，还拿着` : `买入 ${formatPrice(trade.entry)}，${shortDay(trade.exitDay)} 卖出，${change(trade.gain)}` : '';
      if (m.kind === 'miss') return { title: '漏报：没有触发，但行情走出来了', lines: [`${dayText(m.day)} 起，${missText(x.goal, x.legend)}`, `${dayText(m.known)} 达到`] };
      if (m.kind === 'old') return { title: `${x.names[m.v]} 误报，${x.names[m.by]} 不再触发`, lines: [`${dayText(m.day)}，旧规则会在这里触发`, `没有做到：${goal}`, `${dayText(m.known)} 揭晓`] };
      return { title: { wait: '触发，等待揭晓', hit: '命中', false: m.cured ? '误报，后来的规则已经改正' : '误报' }[m.kind], lines: [`${dayText(m.day)} 收盘后触发`, who + (m.rev > 1 ? `，第 ${m.rev} 轮训练` : ''), m.tag, goal, m.known === null ? '' : `${dayText(m.known)} 揭晓`, result, m.note] };
    }
    // Compares two answers and tells what the days in between brought.
    function tellNews(old, now) {
      if (!old || old.symbol !== now.symbol || now.day <= old.day || now.day - old.day > 45) { replay.say([], now.day); return; }
      const rows = [], key = m => m.day + ':' + (m.kind === 'miss' || m.kind === 'old' ? m.kind + (m.v ?? '') : 't');
      for (const x of Object.values(now.strategies)) {
        const past = old.strategies[x.id]; if (x.state !== 'ready' || past?.state !== 'ready' || set.off.includes(x.id)) continue;
        const was = new Map(past.marks.map(m => [key(m), m])), who = `${x.id} ${x.version}`;
        for (const m of x.marks) { const b = was.get(key(m)); if (b && b.kind === m.kind) continue; const row = { look: lookOf(m), side: m.side, kind: m.kind };
          rows.push({ ...row, text: m.kind === 'wait' ? `${who} 触发${m.tag ? '：' + m.tag : ''}` : m.kind === 'hit' ? `命中：${shortDay(m.day)} 的触发走出来了` : m.kind === 'false' ? `误报：${shortDay(m.day)} 的触发没有走出来` : m.kind === 'miss' ? `漏报：${shortDay(m.day)} 起的行情没有触发` : `${x.names[m.v]} 在 ${shortDay(m.day)} 误报，${x.names[m.by]} 避开了` }); }
      }
      // What the code itself wants to say about the newest bar, unless its trigger says it already.
      for (const { id, drawing } of drawn) if (!set.off.includes(id) && !rows.some(r => r.kind === 'wait' && r.text.startsWith(id + ' '))) for (const a of drawing.alerts || []) if (a.i === drawing.times.length - 1) rows.push({ look: 'wait', side: 1, kind: 'alert', text: `${scriptOf(id)?.kind === 'indicator' ? scriptOf(id).name : id} ${a.text}` });
      replay.say(rows.sort((a, b) => (a.kind !== 'wait') - (b.kind !== 'wait')), now.day);
    }

    // ---------- the lines on top of the picture ----------
    const legend = chart.legend; legend.addEventListener('pointerdown', e => e.stopPropagation());
    function head() {
      const rows = [], hidden = clock.hidden;
      if (at) { const { bar } = at, cell = (k, v) => h('span', h('small', k), v); rows.push(h('div.legend-main', h('b', hidden ? '？？？' : at.symbol), !hidden && at.name !== at.symbol && h('span.legend-long', at.name), cell('开', formatPrice(bar.open)), cell('高', formatPrice(bar.high)), cell('低', formatPrice(bar.low)), cell('收', formatPrice(bar.close)), h('span', { className: tone(at.change) }, change(at.change, 2)))); }
      for (const id of drawnOn(ctx.link)) rows.push(own(scriptOf(id))); for (const x of list()) rows.push(line(x));
      legend.replaceChildren(...rows); chart.legendHeight = rows.length ? legend.offsetHeight + 2 : 0;
    }
    // An indicator of one's own: only its name and what can be done with it. It makes no claims to be counted.
    const wrongOf = id => drawn.find(d => d.id === id)?.drawing.problem || scriptOf(id)?.problem, lineOf = text => Number(/^第 (\d+) 行/.exec(text)?.[1]) || undefined, fault = (id, text) => h('button.link.legend-wrong', { type: 'button', title: text, onclick: () => edit(ctx, id, lineOf(text)) }, text);
    const gear = x => hasInputs(x) && iconButton('gear', '设置', e => { popup(e.currentTarget, h('div.input-list', h('div.menu-title', x.kind === 'indicator' ? x.name : '图上显示'), inputs(x, () => void signals())), { width: 270 }).place(); }, { class: 'icon-btn tiny' }), pen2 = x => x && iconButton('edit', '修改代码', () => edit(ctx, x.id), { class: 'icon-btn tiny' });
    const eye = (id, off) => iconButton(off ? 'hide' : 'eye', off ? '显示' : '隐藏', () => { ctx.save({ off: off ? set.off.filter(i => i !== id) : [...set.off, id] }); paint(); }, { class: 'icon-btn tiny' });
    function own(x) {
      const off = set.off.includes(x.id), wrong = wrongOf(x.id);
      return h('div.legend-row', { className: 'legend-row' + (off ? ' is-off' : '') }, h('button.legend-name', { type: 'button', title: '打开代码', onclick: () => edit(ctx, x.id) }, x.name), wrong && fault(x.id, wrong), h('span.legend-tools', gear(x), pen2(x), eye(x.id, off), iconButton('close', '从图上拿掉', () => showIndicator(ctx.link, x.id, false), { class: 'icon-btn tiny' })));
    }
    function line(x) {
      const mine = scriptOf(x.id), wrong = x.state === 'broken' ? x.busy?.text : wrongOf(x.id), off = set.off.includes(x.id), now = ctx.link.get('strategy') === x.id, t = x.tally, several = onChart(ctx.link).length > 1;
      const n = (look, value, title) => value ? h('span.legend-n', { title }, mark(look), value) : '';
      return h('div.legend-row', { className: 'legend-row' + (off ? ' is-off' : '') + (now && several ? ' is-now' : '') },
        h('button.legend-name', { type: 'button', title: now ? '点开这个策略，单独研究' : '设为当前策略', onclick: () => now ? ctx.enter('strategy', { settings: { id: x.id }, title: x.name }) : focusOn(ctx.link, x.id) }, h('b', x.id), x.name), x.version && h('small', x.version + (x.rounds ? ` 第 ${x.round} 轮` : '')),
        wrong ? fault(x.id, wrong) : x.state === 'ready' ? [n('wait', t.wait, `${t.wait} 次触发还没揭晓`), n('hit', t.hit, `命中 ${t.hit} 次`), n('false', t.wrong, `误报 ${t.wrong} 次`), n('miss', t.miss, `漏报 ${t.miss} 次`), n('old', t.old, `旧版误报 ${t.old} 次，现在的版本避开了`), !t.n && !t.miss && h('small', '这只股票还没有触发')] : x.state === 'busy' ? h('small', x.busy?.text || '正在计算') : h('button.link', { type: 'button', onclick: async () => { if (await run(x.id)) void signals(); } }, STATES[x.state] + '，点这里运行'),
        h('span.legend-tools', gear(mine), pen2(mine), eye(x.id, off), iconButton('close', '从图上拿掉', () => takeOff(ctx.link, x.id), { class: 'icon-btn tiny' })));
    }

    // ---------- choosing what to draw ----------
    // One's own indicators stand at the top of the indicator window.
    chart.ownIndicators = close => {
      const box = h('div.indicator-own'), draw = () => box.replaceChildren(h('div.indicator-own-head', h('b', '我的指标'), h('button.btn.small', { type: 'button', onclick: () => { close(); void createAndEdit(ctx, 'indicator'); } }, icon('plus', 12), '新建指标')), ...scriptsOf('indicator').map(x => { const on = drawnOn(ctx.link).includes(x.id); return h('div.indicator-catalog-row', h('div', h('b', x.name), h('small', x.problem || x.idea || '自己写的')), iconButton('edit', `修改 ${x.name} 的代码`, () => { close(); edit(ctx, x.id); }, { class: 'icon-btn small' }), h('button.chart-add-indicator', { type: 'button', 'aria-pressed': String(on), 'aria-label': (on ? '拿掉 ' : '添加 ') + x.name, onclick: () => { showIndicator(ctx.link, x.id, !on); draw(); } }, on ? '×' : '+')); }));
      draw(); return box;
    };
    function choose(anchor) {
      const box = h('div.pick-list'), p = popup(anchor, box, { width: 300 });
      const row = (on, text, note, act, more) => h('div.pick-row', h('button', { type: 'button', 'aria-pressed': String(on), onclick: act }, h('span.menu-icon', on && icon('check', 14)), h('span.menu-label', text, note && h('small', note))), more);
      const draw = () => {
        const on = onChart(ctx.link), all = studio.dataset.strategies, usable = all.filter(x => x.state !== 'other'), over = chart.overlays.list();
        box.replaceChildren(h('div.menu-title', '策略'), ...usable.map(x => { const has = on.includes(x.id), can = x.state === 'ready' || x.state === 'locked' || x.state === 'busy', fix = x.script && iconButton('edit', '修改代码', () => { p.close(); edit(ctx, x.id); }, { class: 'icon-btn small' }); const el = row(has, `${x.id} ${x.name}`, can ? x.state === 'locked' ? STATES.locked : '' : STATES[x.state], async () => { if (has) takeOff(ctx.link, x.id); else if (x.script && can || can && await run(x.id)) putOn(ctx.link, x.id); draw(); }, [fix, can && iconButton('max', '单独研究', () => { p.close(); ctx.enter('strategy', { settings: { id: x.id } }); }, { class: 'icon-btn small' })]); el.classList.toggle('is-out', !can); return el; }),
          h('div.pick-row', h('button', { type: 'button', onclick: () => { p.close(); void createAndEdit(ctx, 'strategy'); } }, h('span.menu-icon', icon('plus', 14)), h('span.menu-label', '新建策略…'))),
          h('hr'), row(set.trades, '买入和卖出', '虚线从买入连到卖出', () => { ctx.save({ trades: !set.trades }); paint(); draw(); }), ...(over.length ? [h('hr'), h('div.menu-title', '图上叠加'), ...over.map(o => row(o.on, o.zh, o.note || o.pack, () => { chart.overlays.set(o.id, !o.on); draw(); }))] : []));
        p.place();
      };
      draw();
    }

    // ---------- keeping up ----------
    // Only bars that can differ from what is on screen are asked for; steps that arrive while one
    // is being drawn are merged into the next.
    async function refresh() {
      if (busy) { again = true; return; } busy = true;
      try { do { again = false; const low = timeOf(Math.min(loaded < 0 ? 0 : loaded, clock.day)) + DAY - 1, from = chart.bars.findLast(b => b.time <= low)?.time ?? 0; if (clock.day < loaded) paint(); await chart.refresh(from); } while (again); } finally { busy = false; }
    }
    function save() {
      const shot = chart.image(), out = document.createElement('canvas'), pad = 34, g = out.getContext('2d'), css = getComputedStyle(document.documentElement), names = list().filter(x => !set.off.includes(x.id)).map(x => `${x.id} ${x.version}`);
      out.width = shot.width; out.height = shot.height + pad; g.fillStyle = css.getPropertyValue('--chart-surface'); g.fillRect(0, 0, out.width, out.height); g.drawImage(shot, 0, pad);
      g.fillStyle = css.getPropertyValue('--chart-text'); g.font = `600 14px ${css.getPropertyValue('--font')}`; g.fillText([clock.hidden ? '盲测' : chart.symbol, chart.interval, clock.hidden ? '' : clock.date, ...names, studio.dataset.kind === 'demo' ? '模拟数据' : ''].filter(Boolean).join(' · '), 12, 22);
      out.toBlob(blob => { const url = URL.createObjectURL(blob); h('a', { href: url, download: `${clock.hidden ? '盲测' : chart.symbol.replace('/', '-') + '-' + clock.date}.png` }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('图片已保存到下载文件夹'); });
    }
    const state = () => { play.setAttribute('aria-pressed', String(replay.active)); chart.hidden = clock.hidden; };
    ctx.on('symbol', symbol => { at = null; chart.show({ symbol }); }); ctx.on('day', () => { state(); if (!clock.picking) void refresh(); }); ctx.on(['strategy', 'pins', 'indicators'], () => { paint(); void signals(); }); ctx.on('strategies', () => void signals());
    ctx.on('theme', () => { chart.theme(); paint(); }); ctx.on('focus', f => { if (f) void chart.focus(f); });
    ctx.cleanup(clock.onPlay(state)); ctx.cleanup(ctx.news.on('strategy', () => void signals()));
    // Lines drawn in another window belong to the same symbol here.
    ctx.cleanup(store.on('draw:3xorange-drawings-v1:', key => dispatchEvent(new CustomEvent('studio:drawings', { detail: { key } }))));
    const sized = new ResizeObserver(() => { chart.legendHeight = legend.childElementCount ? legend.offsetHeight + 2 : 0; }); sized.observe(root);
    state(); void chart.show();
    return { destroy() { sized.disconnect(); replay.destroy(); chart.destroy(); }, menu: () => [ctx.link.get('focus') && { label: '清除图上的交易标记', run: () => { ctx.link.set('focus', null); chart.focus(null); } }, { label: '保存图片', icon: 'camera', run: save }] };
  }
};
