// The 3xOrange.com chart workspace as an embeddable component: any number of them can sit
// side by side. Candles, indicators, drawing tools, price menu and settings behave as on
// the site; data comes from the callbacks, so the component knows nothing about its source.
import { createMarks } from './chart-marks.js';
import { createScripts } from './chart-script.js';

const NAMES = { '1h': ['1时', '1h'], '4h': ['4时', '4h'], '1d': ['日', 'D'], '1w': ['周', 'W'], '1M': ['月', 'M'] };
const DAILY = new Set(['1d', '1w', '1M']);
const APPEARANCE = { gridMode: 'both', gridColor: null, background: null, separator: null, crosshair: true, crosshairColor: null, crosshairStyle: 3, up: null, down: null, candleBorder: true, wick: true, textColor: null, fontSize: 12, scaleBorder: false, scaleBorderColor: null, marginTop: 8, marginBottom: 26, rightOffset: 16 };
const PRICE_MODES = { Normal: ['常规', 'Regular'], Percentage: ['百分比', 'Percentage'], IndexedTo100: ['基准 100', 'Indexed to 100'], Logarithmic: ['对数', 'Logarithmic'] };
const PRICE = { mode: 'Normal', side: 'right', invert: false, priceOnly: false, label: true, line: true, plus: false, lineColor: null, lineStyle: 2, lineWidth: 1 };
const RULES = { gridMode: ['both', 'vert', 'horz', 'none'], crosshairStyle: [0, 1, 2, 3], lineStyle: [0, 1, 2, 3], lineWidth: [1, 2, 3, 4], fontSize: [10, 11, 12, 13, 14, 16], mode: Object.keys(PRICE_MODES), side: ['right', 'left'], marginTop: [0, 40], marginBottom: [0, 60], rightOffset: [0, 100] };
const RANGES = new Set(['marginTop', 'marginBottom', 'rightOffset']);

function valid(key, value, fallback) {
  if (typeof fallback === 'boolean') return typeof value === 'boolean' ? value : fallback;
  if (fallback === null || /Color$|^(background|separator|up|down)$/.test(key)) return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
  if (RANGES.has(key)) return Number.isInteger(value) && value >= RULES[key][0] && value <= RULES[key][1] ? value : fallback;
  return RULES[key]?.includes(value) ? value : fallback;
}
const clean = (defaults, saved) => Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, valid(key, saved?.[key], fallback)]));
const isLight = () => document.documentElement.classList.contains('light');
export const precision = price => price >= 10 ? 2 : price >= 1 ? 4 : Math.min(12, Math.max(6, -Math.floor(Math.log10(Math.abs(price) || 1)) + 5));
// As many digits on the axis as the prices really carry: 4.32 is not written 4.3200.
export function digits(bars) {
  const most = precision(bars.at(-1)?.close ?? 1); let p = Math.min(2, most);
  for (const b of bars.slice(-300)) for (const v of [b.open, b.high, b.low, b.close]) while (p < most && Math.abs(v * 10 ** p - Math.round(v * 10 ** p)) > 1e-6 * Math.max(1, Math.abs(v) * 10 ** p)) p++;
  return p;
}
export const formatPrice = (n, p = precision(Math.abs(n))) => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: Math.min(p, 2), maximumFractionDigits: p }) : '—';

export function palette() {
  return isLight()
    ? { bg: '#f7f6f2', text: '#585c5b', grid: '#e3e1da', up: '#157e62', down: '#c84d61', volumeUp: '#00a477', volumeDown: '#e83c59' }
    : { bg: '#171b1b', text: '#a7b2ad', grid: '#28302f', up: '#41bb94', down: '#ef7181', volumeUp: '#30ba90', volumeDown: '#f0526f' };
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Candle outlines keep contrast with the background whatever fill colors are chosen.
function edge(fill, background) {
  const body = luminance(fill), contrast = (Math.max(body, background) + 0.05) / (Math.min(body, background) + 0.05);
  return contrast >= 2 ? fill : background > 0.5 ? '#151819' : '#d7dfdb';
}

const MARKUP = `
<div class="chart-bar" data-chart-bar>
  <form class="chart-search" role="search"><input type="search" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false"><ul class="search-results" role="listbox" popover="manual"></ul></form>
  <div class="market-intervals" data-market-intervals role="group"></div>
  <div class="chart-actions" data-chart-actions></div>
</div>
<div data-indicator-chips aria-live="off"></div>
<div class="market-chart-content"><div class="market-chart-stage">
  <div class="chart-workspace"><div class="drawing-tools" data-drawing-tools role="toolbar"></div><div class="market-chart" data-market-chart></div></div>
  <div class="chart-legend" data-chart-legend></div>
  <button type="button" class="chart-axis-gear" data-chart-axis aria-haspopup="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3-5 9 5 9h8l5-9-5-9Z"/><circle cx="12" cy="12" r="3"/></svg></button>
  <div class="drawing-status"><span class="chart-visually-hidden" data-drawing-status role="status"></span><span class="chart-visually-hidden" data-drawing-save></span></div>
  <p class="chart-message" role="status" hidden></p>
</div></div>`;

let serial = 0;

/* options: { storage, drawings, lang(), load({symbol,interval}), overlay(id,{symbol,interval,...}), overlays:[{id,zh,en,group,note}],
 *            search(text), scope(), symbol, interval, onSymbol, onInterval, onHover, onReady,
 *            bar: element that takes the controls, timeOf(day), marks: { text, tell }, onOverlays } */
export function createChart(root, options) {
  const LWC = window.LightweightCharts, { storage, overlays = [] } = options, lang = options.lang || (() => 'zh'), tr = (zh, en) => lang() === 'en' ? en : zh;
  const uid = ++serial, scope = new AbortController(), { signal } = scope, $ = selector => root.querySelector(selector);
  const read = (key, fallback) => { try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; } };
  root.classList.add('studio-chart'); root.innerHTML = MARKUP; const controls = $('[data-chart-bar]'), $bar = selector => controls.querySelector(selector);

  let symbol = options.symbol || null, interval = options.interval || '1d', data = null, bars = [], lastTime = null, version = 0, dead = false;
  let appearance = clean(APPEARANCE, read('appearance', {})), display = clean(PRICE, read('price', {})), ratioLock = null, ratioFrame = null, plus = null;
  const active = new Set(read('strategies', []).filter(id => overlays.some(o => o.id === id))), models = new Map(); let focus = null;
  const container = $('[data-market-chart]'), message = $('.chart-message'), stage = $('.market-chart-stage'), legend = $('[data-chart-legend]');
  let hidden = false;

  const style = value => [LWC.LineStyle.Solid, LWC.LineStyle.Dotted, LWC.LineStyle.Dashed, LWC.LineStyle.LargeDashed][value];
  const localization = () => ({ locale: lang() === 'en' ? 'en-US' : 'zh-CN', timeFormatter: time => { if (hidden) { const i = bars.findIndex(b => b.time >= time); return i < 0 ? '' : tr(`第 ${i + 1} 根`, 'Bar ' + (i + 1)); } const label = window.OrangeChartTime.crosshairTime(time, lang(), !DAILY.has(interval)); return lastTime !== null && time > lastTime ? tr('预计 · ', 'Estimated · ') + label : label; } });

  // ---------- chart ----------
  const fontFamily = getComputedStyle(document.body).fontFamily;
  const chart = LWC.createChart(container, {
    autoSize: true, localization: localization(),
    rightPriceScale: { borderVisible: false, entireTextOnly: true },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: appearance.rightOffset, allowShiftVisibleRangeOnWhitespaceReplacement: true },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },   // a vertical swipe scrolls the board
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: true, price: true }, axisDoubleClickReset: { time: true, price: true } },
    layout: { attributionLogo: true, fontFamily, panes: { enableResize: true, separatorColor: '#444c4e44', separatorHoverColor: '#ffb05e66' } },
    crosshair: { mode: LWC.CrosshairMode.Normal }
  });
  const candles = chart.addSeries(LWC.CandlestickSeries, { borderVisible: true });
  const markers = LWC.createSeriesMarkers(candles, []);
  const scripts = createScripts({ chart, series: candles, stage, bars: () => bars, side: () => display.side, priceOnly: () => display.priceOnly, above: () => 0, font: fontFamily }), marks = createMarks({ room: scripts.room, chart, series: candles, stage, bars: () => bars, timeOf: options.timeOf, font: fontFamily, ...options.marks });
  scripts.notesAfter(marks.taken);
  const drawings = new window.OrangeDrawings({ chart, series: candles, container, root, language: lang, storage: options.drawings || storage });
  const indicators = new window.OrangeIndicators({ chart, container, root, language: lang, storage, volumeColors: () => { const c = palette(); return { up: c.volumeUp, down: c.volumeDown }; } });
  indicators.aside = scripts.aside; indicators.again = scripts.again;

  const themeColors = () => { const c = palette(), light = isLight(); return { background: c.bg, gridColor: c.grid, separator: light ? '#d4d1c8' : '#444c4e', crosshairColor: light ? '#9598a1' : '#758696', up: c.up, down: c.down, textColor: c.text, scaleBorderColor: light ? '#d4d1c8' : '#36413e', lineColor: c.up }; };
  function paint() {
    const c = palette(), theme = themeColors(), up = appearance.up || c.up, down = appearance.down || c.down, base = luminance(appearance.background || c.bg), mode = appearance.gridMode, grid = appearance.gridColor || c.grid;
    const cross = { visible: appearance.crosshair, labelVisible: appearance.crosshair, color: appearance.crosshairColor || theme.crosshairColor, style: style(appearance.crosshairStyle) }, border = { borderVisible: appearance.scaleBorder, borderColor: appearance.scaleBorderColor || theme.scaleBorderColor };
    chart.applyOptions({
      layout: { background: { type: 'solid', color: appearance.background || c.bg }, textColor: appearance.textColor || c.text, fontSize: appearance.fontSize, panes: { separatorColor: appearance.separator || '#444c4e44' } },
      grid: { vertLines: { color: grid, visible: mode === 'both' || mode === 'vert' }, horzLines: { color: grid, visible: mode === 'both' || mode === 'horz' } },
      crosshair: { vertLine: cross, horzLine: cross }, leftPriceScale: border, rightPriceScale: border, timeScale: { ...border, rightOffset: appearance.rightOffset }
    });
    candles.applyOptions({ upColor: up, downColor: down, borderVisible: appearance.candleBorder, borderUpColor: edge(up, base), borderDownColor: edge(down, base), wickVisible: appearance.wick, wickUpColor: edge(up, base), wickDownColor: edge(down, base) });
    indicators.paintVolume(); scripts.recolor(); marks.recolor(); renderLines(); renderMarkers();
  }

  // ---------- price scale ----------
  const axis = () => chart.priceScale(display.side, 0), mainHeight = () => chart.panes()[0]?.getHeight() || 0;
  function applyPrice() {
    const left = display.side === 'left';
    chart.applyOptions({ leftPriceScale: { visible: left, entireTextOnly: true }, rightPriceScale: { visible: !left }, handleScale: { axisPressedMouseMove: { time: true, price: ratioLock === null } } });
    candles.applyOptions({ priceScaleId: display.side, lastValueVisible: display.label, priceLineVisible: display.line, priceLineColor: display.lineColor || '', priceLineStyle: style(display.lineStyle), priceLineWidth: display.lineWidth });
    for (const series of lines) series.applyOptions({ priceScaleId: display.side });
    indicators.setPriceAxis(display.side, display.priceOnly); scripts.axis();
    axis().applyOptions({ mode: LWC.PriceScaleMode[display.mode] ?? 0, invertScale: display.invert, scaleMargins: { top: appearance.marginTop / 100, bottom: appearance.marginBottom / 100 } });
    if (plus) plus.hidden = true;
  }
  function matchRatio() {
    if (ratioLock === null) return;
    const range = axis().getVisibleRange(), span = mainHeight() * ratioLock / chart.timeScale().options().barSpacing;
    if (!range || !Number.isFinite(span) || span <= 0 || Math.abs(range.to - range.from - span) < span * 0.003) return;
    const middle = (range.from + range.to) / 2;
    axis().setVisibleRange({ from: middle - span / 2, to: middle + span / 2 });
  }
  function resetPrice() { ratioLock = null; applyPrice(); axis().applyOptions({ autoScale: true }); }
  function lockRatio(on) {
    if (!on) { if (ratioLock !== null) resetPrice(); return; }
    const range = axis().getVisibleRange();
    if (ratioLock !== null || display.mode !== 'Normal' || !range || range.to <= range.from || !mainHeight()) return;
    ratioLock = (range.to - range.from) * chart.timeScale().options().barSpacing / mainHeight();
    applyPrice(); axis().applyOptions({ autoScale: false });
  }
  const keep = () => { storage.setItem('price', JSON.stringify(display)); storage.setItem('appearance', JSON.stringify(appearance)); };
  function changeSettings(patch) {
    const nextLook = clean(APPEARANCE, { ...appearance, ...patch }), nextPrice = clean(PRICE, { ...display, ...patch }), rescale = nextPrice.mode !== display.mode || nextPrice.side !== display.side;
    appearance = nextLook; display = nextPrice; keep();
    if (rescale || display.mode !== 'Normal') ratioLock = null;
    paint(); applyPrice();
    if (rescale) axis().applyOptions({ autoScale: true });
    if (typeof patch.ratio === 'boolean') lockRatio(patch.ratio);
  }
  function settings(tab, from) {
    if (document.querySelector('dialog[open]')) return;
    drawings.cancel();
    window.OrangeChartSettings.open({ host: root, lang, tab, focus: from, colors: themeColors, change: changeSettings, defaults: () => ({ ...APPEARANCE, ...PRICE, ratio: false }),
      values: () => { const range = axis().getVisibleRange(); return { ...appearance, ...display, ratio: ratioLock !== null, ratioAvailable: ratioLock !== null || !!(range && range.to > range.from && mainHeight()) }; } });
  }
  function priceMenu() {
    const gear = $('[data-chart-axis]'), box = window.OrangeChartControls.popup(gear, 'chart-axis-panel');
    gear.title = tr('价格坐标设置', 'Price scale settings'); gear.setAttribute('aria-label', gear.title);
    plus = Object.assign(document.createElement('button'), { type: 'button', className: 'chart-axis-plus', textContent: '+', hidden: true });
    $('.market-chart-stage').append(plus);
    let at = null;
    plus.onclick = () => { if (at) drawings.addPriceLine(at); plus.hidden = true; };
    chart.subscribeCrosshairMove(({ point: p }) => {
      if (!display.plus || !p || p.y < 12 || p.y > mainHeight() - 12) { if (!plus.matches(':hover')) plus.hidden = true; return; }
      at = drawings.point(p.x, p.y); plus.hidden = !at; plus.title = tr('在此价格画水平线', 'Draw a horizontal line at this price'); plus.setAttribute('aria-label', plus.title);
      plus.style.top = container.offsetTop + p.y - 12 + 'px';
      plus.style.left = (display.side === 'left' ? container.offsetLeft + axis().width() - 24 : container.offsetLeft + container.clientWidth - axis().width()) + 'px';
    });
    function render() {
      box.replaceChildren();
      const row = (label, action, checked, disabled = false) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chart-axis-option', textContent: label, disabled, onclick: action }); if (checked !== undefined) b.setAttribute('aria-pressed', String(checked)); box.append(b); };
      const section = (zh, en) => box.append(Object.assign(document.createElement('div'), { className: 'chart-axis-section', textContent: tr(zh, en) }));
      const toggle = (key, label) => row(label, () => { display[key] = !display[key]; keep(); applyPrice(); }, display[key]);
      const range = axis().getVisibleRange();
      row(tr('重置价格坐标', 'Reset price scale'), () => { resetPrice(); box.hidePopover(); });
      row(tr('自动适配屏幕', 'Auto fit'), () => { const auto = !axis().options().autoScale; ratioLock = null; applyPrice(); axis().applyOptions({ autoScale: auto }); }, axis().options().autoScale);
      row(tr('锁定价格与 K 线比例', 'Lock price-to-bar ratio'), () => lockRatio(ratioLock === null), ratioLock !== null, display.mode !== 'Normal' || !range || range.to <= range.from || !mainHeight());
      toggle('priceOnly', tr('仅用 K 线计算自动缩放', 'Scale price series only')); toggle('invert', tr('翻转价格坐标', 'Invert price scale'));
      section('刻度模式', 'Scale mode');
      for (const [key, labels] of Object.entries(PRICE_MODES)) row(tr(...labels), () => changeSettings({ mode: key }), display.mode === key);
      row(display.side === 'left' ? tr('将坐标移至右侧', 'Move scale to right') : tr('将坐标移至左侧', 'Move scale to left'), () => changeSettings({ side: display.side === 'left' ? 'right' : 'left' }));
      section('标签和线条', 'Labels and lines');
      toggle('label', tr('最新价格标签', 'Last price label')); toggle('line', tr('最新价格线', 'Last price line')); toggle('plus', tr('显示加号（添加水平线）', 'Show plus button for horizontal lines'));
      row(tr('更多设置…', 'More settings…'), () => { box.hidePopover(); settings('scales', gear); });
      row(tr('显示全部 K 线', 'Fit all candles'), () => { box.hidePopover(); resetPrice(); if (bars.length) chart.timeScale().setVisibleLogicalRange({ from: 0, to: bars.length - 1 + appearance.rightOffset }); });
      row(tr('回到最新 K 线', 'Go to latest candle'), () => { box.hidePopover(); chart.timeScale().scrollToRealTime(); });
    }
    box.addEventListener('beforetoggle', e => { if (e.newState === 'open') render(); });
    box.addEventListener('click', () => { if (!box.matches(':popover-open')) return; const buttons = () => [...box.querySelectorAll('button')], index = buttons().indexOf(document.activeElement), top = box.scrollTop; render(); box.scrollTop = top; if (index >= 0) buttons()[index]?.focus({ preventScroll: true }); });
  }

  function resetView() {
    if (!bars.length) return;
    drawings.cancel();
    for (let pane = 0; pane < chart.panes().length; pane++) chart.priceScale(display.side, pane).applyOptions({ autoScale: true });
    const visible = Math.max(40, Math.min(160, Math.round(container.clientWidth / 9)));
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - visible + appearance.rightOffset), to: bars.length - 1 + appearance.rightOffset });
  }

  // ---------- overlays ----------
  function renderMarkers() {
    const css = getComputedStyle(document.documentElement), accent = css.getPropertyValue('--chart-accent').trim(), blue = css.getPropertyValue('--viz-1').trim(), list = [];
    for (const m of [...(focus?.symbol === symbol ? focus.marks || [] : []), ...plain().flatMap(x => x.marks || [])]) list.push({ time: m.time, position: m.side === 'sell' ? 'aboveBar' : 'belowBar', shape: m.side === 'sell' ? 'arrowDown' : m.side === 'buy' ? 'arrowUp' : 'circle', color: m.side === 'note' ? accent : blue, text: m.text });
    markers.setMarkers(bars.length ? list.sort((a, b) => a.time - b.time) : []);
  }

  // What a pack may hand over without any drawing code of its own:
  // { lines: [{ name, color, points: [{ time, price }] }], marks: [{ time, side, text }] }
  const lines = [];
  const plain = () => overlays.filter(o => active.has(o.id)).map(o => models.get(o.id)).filter(Boolean);
  function renderLines() {
    for (const series of lines.splice(0)) chart.removeSeries(series);
    const css = getComputedStyle(document.documentElement), known = new Set(bars.map(b => b.time));
    plain().flatMap(m => m.lines || []).slice(0, 8).forEach((line, i) => {
      const color = /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : css.getPropertyValue('--viz-' + (i + 1)).trim();
      const series = chart.addSeries(LWC.LineSeries, { color, title: String(line.name || ''), lineWidth: 2, priceScaleId: display.side, priceLineVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: original => display.priceOnly ? null : original() });
      series.setData((line.points || []).filter(p => known.has(p.time) && Number.isFinite(p.price)).map(p => ({ time: p.time, value: p.price }))); lines.push(series);
    });
  }

  function renderOverlays() { renderLines(); renderMarkers(); }

  async function loadOverlay(id, token = version) {
    if (!active.has(id) || !bars.length) return;
    let model = null; try { model = await options.overlay(id, { symbol, interval }); } catch { /* a pack that fails draws nothing */ }
    if (token !== version || dead) return;
    models.set(id, model); renderOverlays();
  }

  function setOverlay(id, on) { if (on) active.add(id); else active.delete(id); storage.setItem('strategies', JSON.stringify([...active])); renderOverlays(); void loadOverlay(id); options.onOverlays?.(); }

  // ---------- toolbar ----------
  function toolbar() {
    const row = $bar('[data-market-intervals]'); row.setAttribute('aria-label', tr('周期', 'Interval'));
    row.replaceChildren(...(data?.intervals || ['1d', '1w', '1M']).map(value => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: NAMES[value] ? tr(...NAMES[value]) : value, onclick: () => { if (value !== interval) { interval = value; options.onInterval?.(value); void show(); } } }); b.setAttribute('aria-pressed', String(value === interval)); return b; }));
    const input = $bar('.chart-search input'), name = hidden ? tr('盲测中', 'Hidden') : data ? [symbol, data.name === symbol ? '' : data.name].filter(Boolean).join(' ') : symbol || ''; input.placeholder = name || tr('搜索标的', 'Search'); input.style.setProperty('--w', Math.max(8, Math.min(22, [...name].reduce((n, ch) => n + (ch > '\u2e80' ? 1.9 : 1), 0) + 2)) + 'ch');
  }
  function search() {
    const form = $bar('.chart-search'), input = form.firstElementChild, list = form.lastElementChild; let rows = [], at = -1;
    list.id = 'chart-search-' + uid; input.setAttribute('aria-controls', list.id);
    input.title = tr('搜索代码或名称，A/B 看比值', 'Search symbols, or a ratio A/B'); input.setAttribute('aria-label', input.title);
    const close = () => { if (list.matches(':popover-open')) list.hidePopover(); input.setAttribute('aria-expanded', 'false'); at = -1; };
    const pick = row => { input.value = ''; close(); input.blur(); if (row) change(row.id); };
    const render = () => {
      list.replaceChildren(...(rows.length ? rows.map((r, i) => { const li = document.createElement('li'); li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === at)); li.append(Object.assign(document.createElement('b'), { textContent: r.id }), Object.assign(document.createElement('span'), { textContent: r.name === r.id ? r.sector || '' : r.name })); li.onmousedown = e => { e.preventDefault(); pick(r); }; return li; }) : [Object.assign(document.createElement('li'), { className: 'empty', textContent: tr('没有找到匹配的标的', 'No matching symbols') })]));
      if (!list.matches(':popover-open')) list.showPopover(); const at0 = input.getBoundingClientRect(); list.style.left = Math.min(innerWidth - list.offsetWidth - 8, at0.left) + 'px'; list.style.top = at0.bottom + 4 + 'px'; input.setAttribute('aria-expanded', 'true');
    };
    input.oninput = () => { const q = input.value.trim(); at = -1; if (!q) return close(); rows = options.search(q); render(); };
    input.onblur = () => setTimeout(close, 120);
    input.onkeydown = e => {
      if (e.key === 'Escape') { input.value = ''; close(); input.blur(); }
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && rows.length && list.matches(':popover-open')) { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - (at < 0 ? 0 : 1))) % rows.length; render(); list.children[at]?.scrollIntoView({ block: 'nearest' }); }
    };
    form.onsubmit = e => { e.preventDefault(); if (rows.length && list.matches(':popover-open')) pick(rows[Math.max(0, at)]); };
  }

  function hover(time) {
    let i = bars.length - 1;
    if (time !== undefined) { let lo = 0, hi = bars.length - 1; while (lo < hi) { const mid = lo + hi + 1 >> 1; if (bars[mid].time <= time) lo = mid; else hi = mid - 1; } if (bars[lo]?.time === time) i = lo; }
    const bar = bars[i]; if (!bar) return options.onHover?.(null);
    options.onHover?.({ symbol, name: data?.name, bar, change: i ? bar.close / bars[i - 1].close - 1 : null, latest: i === bars.length - 1, label: window.OrangeChartTime.crosshairTime(bar.time, lang(), !DAILY.has(interval)) });
  }
  chart.subscribeCrosshairMove(p => hover(p?.time));

  // ---------- data ----------
  const say = text => { message.textContent = text || ''; message.hidden = !text; };
  function change(next) { if (!next || next === symbol) return; options.onSymbol?.(next); if (symbol !== next) { symbol = next; void show(); } }

  // `reset` clears the old symbol at once so its candles never sit under a new title.
  async function show({ reset = true, since = 0 } = {}) {
    const token = ++version;
    if (!symbol) { say(tr('先在上方搜索一个标的', 'Search for a symbol first')); return; }
    const timer = reset && setTimeout(() => token === version && say(tr('正在读取行情…', 'Loading…')), 250);
    if (reset) { lastTime = null; bars = []; models.clear(); candles.setData([]); indicators.update([], false); renderOverlays(); if (ratioLock !== null) resetPrice(); }
    try {
      const known = !reset && data?.symbol === symbol && data.interval === interval && since > 0 ? bars.filter(b => b.time < since) : null, next = await options.load({ symbol, interval, ...(known?.length && { since }) });
      if (token !== version || dead) return;
      const old = bars, range = chart.timeScale().getVisibleLogicalRange(), first = lastTime === null;
      if (next.interval !== interval) interval = next.interval;
      data = next; say(next.bars.length || known?.length ? '' : tr('研究日期之前没有数据', 'No data before the research date'));
      bars = [...(known?.length ? known : []), ...next.bars.map(([time, open, high, low, close, volume, net]) => ({ time, utcTime: time, open, high, low, close, volume, net }))];
      const axisBars = bars.concat(window.OrangeChartTime.futureAxisPoints(bars.at(-1), interval, true)), p = digits(bars);
      // The space kept free for volume can reach below zero; a price or a ratio cannot.
      candles.applyOptions({ priceFormat: { type: 'custom', minMove: 10 ** -p, formatter: v => v < 0 ? '' : v.toFixed(p) } });
      candles.setData(axisBars); chart.applyOptions({ localization: localization() });
      lastTime = bars.at(-1)?.time ?? null;
      drawings.setContext(`${options.scope?.() || ''}${symbol}`, bars, window.OrangeChartTime.intervalSeconds(interval), axisBars);
      indicators.update(bars, next.ratio, p);
      toolbar();
      if (first) { applyPrice(); if (!placeFocus()) resetView(); }
      else if (range && old.length) { const moved = bars.length - old.length, end = bars.length - 1; chart.timeScale().setVisibleLogicalRange(range.to >= old.length - 2 || range.from > end ? { from: range.from + moved, to: range.to + moved } : range); }
      renderOverlays(); hover();
      for (const id of active) void loadOverlay(id, token);
      options.onReady?.(next);
    } catch (error) { if (token === version && !dead) say(error.message || tr('行情暂时无法读取', 'Data is unavailable')); }
    finally { clearTimeout(timer); }
  }

  function placeFocus() {
    if (!focus || focus.symbol !== symbol || !focus.from || !bars.length) return false;
    const at = time => { let i = bars.findIndex(b => b.time >= time); return i < 0 ? bars.length - 1 : i; }, a = at(focus.from), b = at(focus.to || focus.from), pad = Math.max(20, Math.round((b - a) * 0.4));
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, a - pad * 1.5), to: b + pad });
    axis().applyOptions({ autoScale: true });
    return true;
  }

  // Undo and redo belong to the drawing tools; the row of controls stays short.
  const rail = $('[data-drawing-tools]'); for (const key of ['undo', 'redo']) { const b = drawings.actionButtons[key]; b.className = 'drawing-tool rail-option'; rail.append(b); }
  if (options.bar) options.bar.append(controls);
  priceMenu(); search(); toolbar(); applyPrice(); paint();
  $('[data-drawing-tools]').setAttribute('aria-label', tr('绘图工具', 'Drawing tools'));
  root.addEventListener('chart:reset-view', () => { resetPrice(); resetView(); }); root.addEventListener('chart:settings', () => settings(null, container));
  chart.timeScale().subscribeVisibleLogicalRangeChange(() => { if (ratioLock !== null) { cancelAnimationFrame(ratioFrame); ratioFrame = requestAnimationFrame(matchRatio); } });
  let frame = 0;
  const sized = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (!dead && root.offsetParent) indicators.layout(); }); });
  sized.observe($('.market-chart-stage'));

  return {
    show(next = {}) { let changed = false; if (next.symbol && next.symbol !== symbol) { symbol = next.symbol; changed = true; } if (next.interval && next.interval !== interval) { interval = next.interval; changed = true; } if (changed || !bars.length) return show(); },
    // `since`: the first bar that may differ from what is on screen.
    refresh: since => show({ reset: false, since }),
    set ownIndicators(make) { indicators.own = make; },
    marks, scripts, legend, stage, controls, chart, series: candles, container,
    set legendHeight(px) { indicators.offset = px; indicators.positionHeaders(); },
    overlays: { list: () => overlays.map(o => ({ ...o, on: active.has(o.id) })), set: setOverlay },
    // A pane worth having for this data, added unless one like it is there already.
    offer(key) { if (!indicators.instances.some(x => x.key === key)) indicators.add(key); },
    // In a blind run neither the name nor the dates may show.
    set hidden(on) { hidden = on; chart.applyOptions({ localization: localization(), timeScale: { tickMarkFormatter: on ? () => '' : undefined } }); toolbar(); },
    rail(on) { root.classList.toggle('no-rail', !on); requestAnimationFrame(() => indicators.layout()); },
    focus(next) { focus = next; if (!focus) { renderMarkers(); return; } if (focus.symbol !== symbol) { symbol = focus.symbol; return show(); } renderMarkers(); placeFocus(); },
    theme: () => { paint(); drawings.repaint(); },
    get symbol() { return symbol; }, get interval() { return interval; }, get bars() { return bars; },
    image: () => chart.takeScreenshot(true),
    destroy() { dead = true; version++; scope.abort(); sized.disconnect(); marks.destroy(); scripts.destroy(); controls.remove(); cancelAnimationFrame(frame); cancelAnimationFrame(ratioFrame); drawings.destroy(); indicators.destroy(); chart.remove(); root.replaceChildren(); }
  };
}
