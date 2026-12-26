// Bar replay. The research date is shared by everything on screen, so playing one chart plays
// them all: the strategies speak bar by bar, and the lists and reports follow.
import { api, clock, studio } from '/app/state.js';
import { h, icon, iconButton, menu, modal, toast } from '/app/ui.js';
import { mark, onChart, shortDay } from '/app/signals.js';

const SPEEDS = [[0.5, '2 秒 1 根'], [1, '每秒 1 根'], [2, '每秒 2 根'], [4, '每秒 4 根'], [8, '每秒 8 根'], [20, '每秒 20 根']];
let owner = null;                                                    // with several charts only one carries the controls

/* ui: { ctx, chart, stage, reload(), dayAt(time) } */
export function createReplay({ ctx, chart, reload, dayAt }) {
  const el = h('div.replay', { hidden: true, role: 'toolbar', 'aria-label': '回放' }), line = h('div.replay-cut', { hidden: true }, h('i', icon('cut', 15)), h('span')), news = h('button.replay-news', { type: 'button', hidden: true });
  chart.stage.append(line);
  let stopAt = ctx.area.getItem('stop') !== false, before = 0, quiet = 0;
  const active = () => clock.picking || clock.hidden || !clock.latest, shown = () => active() && owner === ctx.id;

  // ---------- choosing where to begin ----------
  function pick() { owner = ctx.id; before = clock.day; clock.stop(); clock.picking = true; clock.said(); void reload(true); }
  function unpick() { if (!clock.picking) return; clock.picking = false; line.hidden = true; clock.said(); void reload(true); }
  function start(day) { clock.picking = false; line.hidden = true; news.hidden = true; clock.set(Math.min(day, clock.limit - 1)); clock.said(); void reload(true); }
  const place = p => {
    if (!clock.picking || owner !== ctx.id) return;
    const pane = chart.chart.panes()[0]?.getHTMLElement(); if (!p?.point || p.time === undefined || !pane) { line.hidden = true; return; }
    const box = chart.stage.getBoundingClientRect(), left = pane.getBoundingClientRect().left - box.left + chart.chart.priceScale('left').width(), x = chart.chart.timeScale().timeToCoordinate(p.time), day = dayAt(p.time);
    line.hidden = x === null || day === null; if (line.hidden) return; line.style.left = left + x + 'px'; line.style.right = chart.chart.priceScale('right').width() + 'px'; line.lastChild.textContent = clock.dates[Math.min(day, clock.limit)];
  };
  chart.chart.subscribeCrosshairMove(place);
  chart.chart.subscribeClick(p => { if (!clock.picking || owner !== ctx.id || p.time === undefined) return; const day = dayAt(p.time); if (day !== null) start(day); });

  const dates = () => { const d = studio.dataset.symbols.find(s => s.id === String(ctx.link.get('symbol')).split('/')[0]); return [d?.from ?? 0, Math.min(d?.to ?? clock.limit, clock.limit)]; };
  async function byDate() {
    const input = h('input', { type: 'date', value: clock.date, min: clock.dates[0], max: clock.dates[clock.limit], autofocus: true, 'aria-label': '日期' });
    const day = await modal('从哪一天开始', h('label.field', h('span', '日期'), input, h('small', `${clock.dates[0]} 至 ${clock.dates[clock.limit]}`)), { actions: [{ label: '取消', value: null }, { label: '开始', main: true, run: () => input.value ? clock.find(input.value) : undefined }] });
    if (day !== null) { owner = ctx.id; start(day); }
  }
  // A stock and a day nobody chose, without names or dates: only the picture is left to judge.
  function blind() {
    const all = studio.dataset.symbols.filter(s => Math.min(s.to, clock.limit) - s.from > 500); if (!all.length) return toast('这个数据集太短，做不了随机盲测');
    const s = all[Math.floor(Math.random() * all.length)], end = Math.min(s.to, clock.limit), day = Math.floor(s.from + 250 + Math.random() * (end - s.from - 400));
    clock.stop(); clock.picking = false;
    if (ctx.compact) { ctx.enter('chart', { link: { symbol: s.id, focus: null }, settings: { blind: day } }); return; }
    ctx.link.set('symbol', s.id); hide(day);
  }
  function hide(day) { owner = ctx.id; clock.hidden = true; start(day); chart.hidden = true; }
  function reveal() { clock.hidden = false; chart.hidden = false; clock.said(); void reload(true); toast(`${ctx.link.get('symbol')}，${clock.date}`); }

  const from = anchor => menu(anchor, [
    { label: '在图上选', icon: 'cut', run: pick }, { label: '选日期…', icon: 'calendar', run: byDate }, { label: '数据开头', icon: 'prev', run: () => { owner = ctx.id; start(Math.min(dates()[0] + 60, clock.limit - 1)); } },
    { label: '随机一天', icon: 'replay', run: () => { const [a, b] = dates(); owner = ctx.id; start(Math.floor(a + 200 + Math.random() * Math.max(1, b - a - 260))); } }, '-', { label: '随机盲测', note: '随机挑股票和日期，隐藏名字', icon: 'hide', run: blind }]);
  const speed = anchor => menu(anchor, SPEEDS.map(([v, label]) => ({ label, checked: clock.speed === v, run: () => { clock.speed = v; if (clock.playing) clock.play(v); else draw(); } })));
  async function jump(way, any) {
    clock.stop(); const ids = onChart(ctx.link); if (!ids.length) return toast('图上还没有策略，先从“策略”里加一个');
    const { found } = await api.get('next', { ids: ids.join(), symbol: any ? undefined : String(ctx.link.get('symbol')).split('/')[0], day: clock.date, way });
    if (!found) return toast(any ? '后面没有触发了' : way > 0 ? '这只股票后面没有触发了' : '这只股票前面没有触发');
    if (any) ctx.link.set('symbol', found.id); clock.set(found.day);
  }
  const hop = anchor => menu(anchor, [{ label: '这只股票的下一个触发', icon: 'jump', run: () => jump(1) }, { label: '这只股票的上一个触发', icon: 'prev', run: () => jump(-1) }, ...(clock.hidden ? [] : [{ label: '任意股票的下一个触发', icon: 'search', run: () => jump(1, true) }]), '-', { label: '出现触发时自动暂停', checked: stopAt, run: () => { stopAt = !stopAt; ctx.area.setItem('stop', stopAt); } }]);

  function draw() {
    owner ||= active() ? ctx.id : null; el.hidden = !shown(); chart.stage.classList.toggle('is-picking', clock.picking && owner === ctx.id); if (el.hidden) { line.hidden = true; return; }
    const playing = !!clock.playing, end = clock.day >= clock.limit;
    if (clock.picking) { el.replaceChildren(h('span.replay-ask', icon('cut', 14), '在图上点一根 K 线，从那里开始回放'), h('button.btn.small', { type: 'button', onclick: e => from(e.currentTarget) }, '其他起点', icon('down', 12)), h('span.bar-space'), iconButton('close', '取消', () => { unpick(); clock.set(before); }, { class: 'icon-btn small' })); return; }
    el.replaceChildren(
      h('button.btn.small.replay-from', { type: 'button', title: '换一个起点', onclick: e => from(e.currentTarget) }, icon('cut', 13), h('span', '起点'), icon('down', 12)),
      h('span.replay-keys', iconButton('prev', '后退一根（Shift+←）', () => { clock.stop(); clock.step(-1); }), iconButton(playing ? 'pause' : 'play', playing ? '暂停（Shift+↓）' : '播放（Shift+↓）', () => playing ? clock.stop() : clock.play(), { class: 'icon-btn is-main', disabled: end }), iconButton('next', '前进一根（Shift+→）', () => { clock.stop(); clock.step(1); }, { disabled: end })),
      h('button.bar-btn.replay-speed', { type: 'button', title: '速度', onclick: e => speed(e.currentTarget) }, (clock.speed < 1 ? '½' : clock.speed) + '×'),
      h('button.icon-btn', { type: 'button', title: '跳到触发', 'aria-label': '跳到触发', onclick: e => hop(e.currentTarget) }, icon('jump')), news, h('span.bar-space'),
      clock.hidden ? h('button.btn.small.cta', { type: 'button', onclick: reveal }, '揭晓') : h('button.btn.small', { type: 'button', title: '退出回放，看到最新', onclick: () => clock.leave() }, h('span', '到最新'), icon('end', 13)));
  }

  /* What one step brought, told in one line: a trigger, an answer, a miss, an alarm an older version
   * would have raised. `rows`: [{ look, side, text, kind }] */
  function say(rows, day) {
    if (!shown()) return;
    if (!rows.length) { if (++quiet > 12) news.hidden = true; else news.classList.add('is-old'); return; }
    quiet = 0; news.hidden = false; news.classList.remove('is-old'); news.replaceChildren(...rows.slice(0, 2).map(r => h('span', mark(r.look, { side: r.side }), h('b', shortDay(day)), r.text)), rows.length > 2 ? h('span.muted', `还有 ${rows.length - 2} 条`) : ''); news.title = rows.map(r => r.text).join('\n'); news.onclick = () => ctx.compact && !clock.hidden && ctx.open('cases');
    if (stopAt && clock.playing && rows.some(r => r.kind === 'wait')) clock.stop();
  }
  const off = [clock.on(() => draw()), clock.onPlay(() => draw())], esc = e => { if (e.key === 'Escape' && clock.picking && owner === ctx.id) { e.preventDefault(); e.stopPropagation(); unpick(); } };
  addEventListener('keydown', esc, true); draw();
  if (ctx.settings.blind !== undefined && !ctx.compact) { const day = ctx.settings.blind; ctx.save({ blind: undefined }); queueMicrotask(() => hide(day)); }
  return {
    el, say, draw, get picking() { return clock.picking && owner === ctx.id; }, get active() { return active(); },
    toggle() { if (clock.picking) unpick(); else if (!active()) pick(); else if (owner !== ctx.id) { owner = ctx.id; clock.said(); } else clock.leave(); },
    destroy() { for (const f of off) f(); removeEventListener('keydown', esc, true); if (owner === ctx.id) { owner = null; clock.picking = false; if (clock.hidden) clock.hidden = false; queueMicrotask(() => clock.said()); } }
  };
}
