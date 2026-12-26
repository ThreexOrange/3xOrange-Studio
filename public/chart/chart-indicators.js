/* Browser-only indicators. Calculations use the vendored MIT-licensed technicalindicators.
 * No research service, external request, account key or Pine interpreter is involved. */
(function (global) {
  'use strict';
  const specs = {
    vol: { name: 'VOL', zh: '成交量柱 · 按 K 线涨跌着色', en: 'Volume bars · colored by candle direction', fields: [], color: '#8c9a96' },
    flow: { name: '净买卖', zh: '主动买入减主动卖出，占当天成交量的比例', en: 'Active buying minus active selling, share of volume', fields: [], color: '#8c9a96', needs: 'net' },
    ema: { name: 'EMA', zh: '指数移动平均线', en: 'Exponential moving average', overlay: true, fields: [['period', 20, 2, 500]], color: '#ffb05e' },
    sma: { name: 'SMA', zh: '简单移动平均线', en: 'Simple moving average', overlay: true, fields: [['period', 50, 2, 500]], color: '#55b8f3' },
    bb: { name: 'BOLL', zh: '布林带', en: 'Bollinger Bands', overlay: true, fields: [['period', 20, 2, 500], ['stdDev', 2, 0.1, 10]], color: '#ae97ee' },
    kc: { name: 'KC', zh: '肯特纳通道 · EMA ± ATR', en: 'Keltner Channel · EMA ± ATR', overlay: true, fields: [['period', 20, 2, 500], ['atrPeriod', 10, 2, 200], ['multiplier', 2, 0.1, 10]], color: '#5cbfaa' },
    vwap: { name: 'VWAP', zh: '成交量加权均价 · 每日 UTC 重置', en: 'Volume-weighted price · resets daily at UTC midnight', overlay: true, fields: [], color: '#e4c961' },
    rsi: { name: 'RSI', zh: '相对强弱指标', en: 'Relative Strength Index', fields: [['period', 14, 2, 200]], color: '#b69bff' },
    macd: { name: 'MACD', zh: '快慢线与柱状图', en: 'MACD, signal and histogram', fields: [['fastPeriod', 12, 2, 100], ['slowPeriod', 26, 3, 200], ['signalPeriod', 9, 2, 100]], color: '#58adfa' },
    stoch: { name: 'STOCH', zh: '随机指标 %K / %D', en: 'Stochastic %K / %D', fields: [['period', 14, 2, 200], ['signalPeriod', 3, 2, 100]], color: '#58adfa' },
    atr: { name: 'ATR', zh: '平均真实波幅', en: 'Average True Range', fields: [['period', 14, 2, 200]], color: '#e0a56c' },
    adx: { name: 'ADX', zh: '趋势强度及 +DI / −DI', en: 'Trend strength and +DI / −DI', fields: [['period', 14, 2, 200]], color: '#e0bc61' }
  };
  // Columns that take the colors of the candles: green above, red below.
  const SIGNED = new Set(['vol', 'flow']), share = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0) + '%';
  const fieldNames = { period: ['周期', 'Period'], atrPeriod: ['ATR 周期', 'ATR period'], multiplier: ['倍数', 'Multiplier'], stdDev: ['标准差倍数', 'Deviation'], fastPeriod: ['快线', 'Fast'], slowPeriod: ['慢线', 'Slow'], signalPeriod: ['信号线', 'Signal'] };
  const defaults = key => Object.fromEntries(specs[key].fields.map(([k, v]) => [k, v]));
  function validate(key, input) {
    if (!Object.hasOwn(specs, key)) return null;
    const p = {};
    for (const [k, d, min, max] of specs[key].fields) {
      const n = Number(input?.[k] ?? d);
      if (!Number.isFinite(n) || n < min || n > max || (!['stdDev', 'multiplier'].includes(k) && !Number.isInteger(n))) return null;
      p[k] = n;
    }
    if (key === 'macd' && p.fastPeriod >= p.slowPeriod) return null;
    return p;
  }
  function calculate(key, bars, p = defaults(key), lib = global) {
    if (!bars.length) return {};
    const values = bars.map(x => x.close), high = bars.map(x => x.high), low = bars.map(x => x.low), close = values;
    const align = (output, field) => output.flatMap((v, i) => {
      const value = field ? v[field] : v;
      return Number.isFinite(value) ? [{ time: bars[bars.length - output.length + i].time, value }] : [];
    });
    if (key === 'ema' || key === 'sma' || key === 'rsi') return { main: align(lib[key]({ values, period: p.period })) };
    if (key === 'atr') return { main: align(lib.atr({ high, low, close, period: p.period })) };
    if (key === 'bb') {
      const data = lib.bollingerbands({ values, period: p.period, stdDev: p.stdDev });
      return { main: align(data, 'middle'), upper: align(data, 'upper'), lower: align(data, 'lower') };
    }
    if (key === 'kc') {
      const center = align(lib.ema({ values, period: p.period }));
      const atr = new Map(align(lib.atr({ high, low, close, period: p.atrPeriod })).map(x => [x.time, x.value]));
      const main = center.filter(x => atr.has(x.time));
      return { main, upper: main.map(x => ({ time: x.time, value: x.value + p.multiplier * atr.get(x.time) })), lower: main.map(x => ({ time: x.time, value: x.value - p.multiplier * atr.get(x.time) })) };
    }
    if (key === 'vwap') {
      let day = null, pv = 0, volume = 0;
      return { main: bars.flatMap(b => {
        const d = Math.floor((b.utcTime ?? b.time) / 86400);
        if (d !== day) { day = d; pv = 0; volume = 0; }
        if (b.volume > 0) { pv += ((b.high + b.low + b.close) / 3) * b.volume; volume += b.volume; }
        return volume ? [{ time: b.time, value: pv / volume }] : [];
      }) };
    }
    if (key === 'vol') return { main: bars.flatMap(b => Number.isFinite(b.volume) && b.volume >= 0 ? [{ time: b.time, value: b.volume, up: b.close >= b.open }] : []) };
    if (key === 'flow') return { main: bars.flatMap(b => Number.isFinite(b.net) && b.volume > 0 ? [{ time: b.time, value: b.net / b.volume, up: b.net >= 0 }] : []) };
    if (key === 'macd') {
      const data = lib.macd({ values, ...p, SimpleMAOscillator: false, SimpleMASignal: false });
      return { main: align(data, 'MACD'), signal: align(data, 'signal'), histogram: align(data, 'histogram') };
    }
    if (key === 'stoch') {
      const data = lib.stochastic({ high, low, close, period: p.period, signalPeriod: p.signalPeriod });
      return { main: align(data, 'k'), signal: align(data, 'd') };
    }
    if (key === 'adx') {
      const data = lib.adx({ high, low, close, period: p.period });
      return { main: align(data, 'adx'), plus: align(data, 'pdi'), minus: align(data, 'mdi') };
    }
    return {};
  }
  const fieldsFor = key => key === 'macd' ? ['histogram', 'main', 'signal'] : ['bb', 'kc'].includes(key) ? ['upper', 'lower', 'main'] : key === 'adx' ? ['main', 'plus', 'minus'] : key === 'stoch' ? ['main', 'signal'] : ['main'];
  const uid = () => global.crypto?.randomUUID?.() || `indicator-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const colors = ['#ffb05e', '#55b8f3', '#b69bff', '#46cba6', '#ed7fa2', '#e4ce69', '#88a4e8', '#b6cd7e'];
  const isColor = value => /^#[\da-f]{6}$/i.test(value);
  function instance(key, params = defaults(key), index = 0) {
    const styles = Object.fromEntries(fieldsFor(key).map(field => [field, {
      color: field === 'signal' ? '#f5a65b' : field === 'plus' ? '#2ebd85' : field === 'minus' ? '#f6465d' : index ? colors[index % colors.length] : specs[key].color,
      width: field === 'main' ? 2 : 1, lineStyle: 0, visible: true,
      ...(field === 'histogram' ? { upColor: '#2ebd85', downColor: '#f6465d' } : {})
    }]));
    return { id: uid(), key, params: { ...params }, styles, visible: true };
  }
  // Version 3 moved volume from an always-on overlay into the VOL pane indicator.
  // Older settings, and first visits, start with VOL unless volume had been switched off.
  const SETTINGS_VERSION = 3;
  function normalizeSettings(saved) {
    const rows = Array.isArray(saved?.instances) ? saved.instances : Object.entries(saved?.config || {}).map(([key, params]) => ({ key, params }));
    const ids = new Set(), instances = [];
    for (const row of rows.slice(0, 32)) {
      if (!row || !Object.hasOwn(specs, row.key)) continue;
      const params = validate(row.key, row.params); if (!params) continue;
      const item = instance(row.key, params, instances.filter(x => x.key === row.key).length);
      if (typeof row.id === 'string' && row.id.length < 100 && !ids.has(row.id)) item.id = row.id;
      ids.add(item.id); item.visible = row.visible !== false;
      for (const field of fieldsFor(row.key)) {
        const input = row.styles?.[field]; if (!input) continue;
        const style = item.styles[field];
        for (const k of ['color', 'upColor', 'downColor']) if (isColor(input[k])) style[k] = input[k];
        if ([1, 2, 3, 4].includes(input.width)) style.width = input.width;
        if ([0, 1, 2, 3, 4].includes(input.lineStyle)) style.lineStyle = input.lineStyle;
        style.visible = input.visible !== false;
      }
      instances.push(item);
    }
    if (saved?.version !== SETTINGS_VERSION && saved?.volume !== false && !instances.some(x => x.key === 'vol') && instances.length < 32) instances.unshift(instance('vol'));
    return { instances };
  }
  function workspaceSize(width,viewportHeight,extraHeights=[],available=null){
    const mainHeight=width<650?Math.max(420,Math.min(850,viewportHeight*.62)):Math.max(480,Math.min(1100,viewportHeight-325));
    return {mainHeight,height:Math.round(available===null?mainHeight+extraHeights.reduce((a,b)=>a+b,0):Math.max(80,available))};
  }
  global.OrangeIndicatorMath = { specs, defaults, validate, calculate, instance, normalizeSettings, workspaceSize };
  if (!global.document) return;
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  global.OrangeIndicators = class {
    constructor({ chart, container, root, volumeColors, language, onResize, storage = global.localStorage }) {
      Object.assign(this, { chart, container, root, volumeColors, language, onResize, storage });
      this.L = global.LightweightCharts; this.bars = []; this.entries = []; this.instances = []; this.ratio = false; this.carried = false; this.heights = new Map();
      try {
        const saved = JSON.parse(this.storage.getItem('3xorange-indicators-v2') ?? '{}');
        Object.assign(this, normalizeSettings(saved));
      } catch {}
      this.button = el('button', 'chart-action'); this.button.type = 'button'; this.button.onclick = () => this.open(); root.querySelector('[data-chart-actions]').prepend(this.button);
      this.chips = root.querySelector('[data-indicator-chips]'); this.chips.className = 'chart-indicator-legends'; this.container.append(this.chips);
      this.chips.addEventListener('mousedown', e => e.stopPropagation()); this.chips.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
      this.chart.subscribeCrosshairMove(p => this.renderValues(p));
      this.observer = new ResizeObserver(() => this.positionHeaders()); this.observer.observe(container);
      this.rebuild(); this.translate();
    }
    destroy() { this.observer.disconnect(); this.dialog?.close(); }
    en() { return this.language() === 'en'; }
    text(zh, en) { return this.en() ? en : zh; }
    label(k, p) { return specs[k].name + (specs[k].fields.length ? ' ' + specs[k].fields.map(([f]) => p[f]).join('/') : ''); }
    save() { try { this.storage.setItem('3xorange-indicators-v2', JSON.stringify({ version: SETTINGS_VERSION, instances: this.instances })); } catch {} }
    translate() { this.button.textContent = this.text('指标', 'Indicators'); this.button.title = this.text('添加技术指标（同类可重复添加）', 'Add indicators, including multiple copies'); this.buildHeaders(); }
    rebuild() {
      this.aside?.();
      for (const entry of this.entries) if (entry.pane) this.heights.set(entry.id, this.chart.panes()[entry.pane]?.getHeight());
      for (const entry of [...this.entries].reverse()) for (const s of [...Object.values(entry.series)].reverse()) this.chart.removeSeries(s);
      this.entries = []; let pane = 1;
      for (const item of this.instances) {
        if (specs[item.key].needs && !this.carried) continue;      // kept in the settings, but takes no room here
        const { key, params, styles } = item, spec = specs[key], index = spec.overlay ? 0 : pane++, series = {};
        for (const field of fieldsFor(key)) {
          const style = styles[field], volume = key === 'vol', columns = SIGNED.has(key), histogram = field === 'histogram' || columns;
          series[field] = this.chart.addSeries(histogram ? this.L.HistogramSeries : this.L.LineSeries, {
            color: style.color, lineWidth: style.width, lineStyle: style.lineStyle, visible: item.visible && style.visible,
            title: '', priceLineVisible: false, lastValueVisible: field === 'main', crosshairMarkerVisible: !histogram,
            priceScaleId: this.axisSide||'right',
            autoscaleInfoProvider: spec.overlay ? original=>this.priceOnly?null:original() : undefined,
            priceFormat: spec.overlay ? undefined : volume ? { type: 'volume' } : key === 'flow' ? { type: 'custom', minMove: 0.01, formatter: share } : { type: 'price', precision: 2, minMove: 0.01 }
          }, index);
        }
        if (!spec.overlay) {
          series.main.priceScale().applyOptions({ scaleMargins: key === 'vol' ? { top: 0.25, bottom: 0 } : key === 'flow' ? { top: 0.2, bottom: 0.06 } : { top: 0.23, bottom: 0.12 } });
          const levels = key === 'rsi' ? [30, 70] : key === 'stoch' ? [20, 80] : key === 'adx' ? [25] : key === 'macd' || key === 'flow' ? [0] : [];
          for (const price of levels) series.main.createPriceLine({ price, color: '#78868a88', lineWidth: 1, lineStyle: 2, axisLabelVisible: key !== 'flow', title: '' });
        }
        this.entries.push({ ...item, pane: index, series, data: {} });
      }
      this.again?.(); this.layout(); this.buildHeaders(); this.update(this.bars, this.ratio); this.save();
    }
    setPriceAxis(side,priceOnly){
      this.axisSide=side;this.priceOnly=priceOnly;
      for(const entry of this.entries)for(const series of Object.values(entry.series)){
        series.applyOptions(entry.pane?{priceScaleId:side}:{priceScaleId:side,autoscaleInfoProvider:original=>this.priceOnly?null:original()});
      }
      this.positionHeaders();
    }
    layout() {
      const small = this.root.clientWidth < 650, panes = this.chart.panes(), extra = this.entries.filter(e => e.pane);
      const heights = extra.map(e => Math.max(110, this.heights.get(e.id) || (small ? 140 : 170)));
      let available=null;
      if(this.root.querySelector('.market-chart-content')||this.root.classList.contains('chart-expanded')){
        const workspace=this.container.parentElement,style=getComputedStyle(workspace);
        const measured=workspace.clientHeight-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0);
        if(measured>0)available=measured;
      }
      const {height,mainHeight}=workspaceSize(this.root.clientWidth,innerHeight,heights,available);
      this.container.style.height = height + 'px'; this.root.style.setProperty('--workspace-chart-height', height + 'px');
      if (panes[0]) panes[0].setStretchFactor(mainHeight);
      extra.forEach((e, i) => panes[e.pane]?.setStretchFactor(heights[i]));
      requestAnimationFrame(() => this.positionHeaders()); this.onResize?.();
    }
    positionHeaders() {
      const base = this.container.getBoundingClientRect();
      for (const group of this.chips.children) {
        const pane = this.chart.panes()[+group.dataset.pane], element = pane?.getHTMLElement(); if (!element) continue;
        const rect = element.getBoundingClientRect(), leftAxis=this.chart.priceScale('left',+group.dataset.pane).width();
        // The TradingView mark sits at the foot of the last pane; in a low one the two would meet.
        const beside = +group.dataset.pane === this.chart.panes().length - 1 && rect.height < 72 ? 42 : 0;
        group.style.top = `${rect.top - base.top + 7 + (+group.dataset.pane ? 0 : this.offset || 0)}px`; group.style.left = `${Math.max(leftAxis+6, rect.left - base.left + 7) + beside}px`;
        group.style.maxHeight = `${Math.max(28, rect.height * .48)}px`; group.style.maxWidth = `${Math.max(180, this.chart.timeScale().width() - 20)}px`;
      }
    }
    update(bars, ratio = false, precision = this.pricePrecision) {
      this.pricePrecision = precision;
      this.bars = bars; this.ratio = ratio;
      const carried = bars.length ? bars.some(b => Number.isFinite(b.net)) : this.carried; if (carried !== this.carried) { this.carried = carried; this.rebuild(); return; }
      // Identical copies share calculations while keeping independent styles and controls.
      const cache = new Map();
      for (const entry of this.entries) {
        const key = entry.key + JSON.stringify(entry.params);
        // A ratio has no meaningful volume, so VWAP and VOL stay empty there.
        if (!cache.has(key)) cache.set(key, ['vwap', 'vol', 'flow'].includes(entry.key) && ratio ? {} : calculate(entry.key, bars, entry.params));
        entry.data = cache.get(key);
        if (SIGNED.has(entry.key)) { this.paintVolume(entry); continue; }
        for (const [field, s] of Object.entries(entry.series)) {
          if (specs[entry.key].overlay && Number.isInteger(precision)) s.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
          let data = entry.data[field] || [];
          if (field === 'histogram') data = data.map(x => ({ ...x, color: x.value >= 0 ? entry.styles.histogram.upColor + 'aa' : entry.styles.histogram.downColor + 'aa' }));
          s.setData(data);
        }
      }
      this.renderValues(); requestAnimationFrame(() => this.positionHeaders());
    }
    // Volume bars follow the chart's own up/down colors, including after a theme change.
    paintVolume(only) {
      const { up = '#2ebd85', down = '#f6465d' } = this.volumeColors?.() || {};
      for (const entry of only ? [only] : this.entries.filter(x => SIGNED.has(x.key))) {
        entry.series.main.setData((entry.data.main || []).map(x => ({ time: x.time, value: x.value, color: x.up ? up : down })));
      }
    }
    buildHeaders() {
      this.chips.replaceChildren(); const groups = new Map();
      for (const entry of this.entries) {
        let group = groups.get(entry.pane);
        if (!group) {
          group = el('div', 'indicator-pane-header'); group.dataset.pane = entry.pane; groups.set(entry.pane, group); this.chips.append(group);
          if (!entry.pane) { const fold = el('button', 'indicator-fold', this.text('指标 ▾', 'Indicators ▾')); fold.type = 'button'; fold.onclick = () => { group.classList.toggle('collapsed'); fold.textContent = group.classList.contains('collapsed') ? this.text('指标 ▸', 'Indicators ▸') : this.text('指标 ▾', 'Indicators ▾'); }; group.append(fold); }
        }
        const row = el('div', 'indicator-header-row' + (entry.visible ? '' : ' muted')); row.dataset.indicatorHeader = entry.id; row.style.setProperty('--indicator-color', entry.styles.main.color);
        const label = this.label(entry.key, entry.params), title = el('button', 'indicator-title', label); title.type = 'button'; title.onclick = () => this.settings(entry.id); title.title = this.text('参数与样式设置', 'Inputs and style settings');
        const value = el('span', 'indicator-value', '—'); entry.valueElement = value;
        const controls = el('span', 'indicator-header-actions');
        for (const [icon, zh, en, callback] of [
          [entry.visible ? '◉' : '⊘', '显示 / 隐藏 ', 'Show / hide ', () => this.toggle(entry.id)],
          ['⚙', '设置 ', 'Settings ', () => this.settings(entry.id)],
          ['⧉', '复制 ', 'Duplicate ', () => this.duplicate(entry.id)],
          ['×', '移除 ', 'Remove ', () => this.remove(entry.id)]
        ]) { const b = el('button', '', icon); b.type = 'button'; b.title = this.text(zh, en) + label; b.setAttribute('aria-label', b.title); b.onclick = callback; controls.append(b); }
        row.append(title, value, controls); row.ondblclick = () => this.settings(entry.id); group.append(row);
      }
      this.renderValues(); requestAnimationFrame(() => {
        this.observer.disconnect(); this.observer.observe(this.container);
        for (const pane of this.chart.panes()) { const element = pane.getHTMLElement(); if (element) this.observer.observe(element); }
        this.positionHeaders();
      });
    }
    renderValues(param) {
      for (const entry of this.entries) {
        if (!entry.valueElement) continue;
        const item = param?.time != null ? param.seriesData?.get(entry.series.main) : entry.data.main?.at(-1);
        entry.valueElement.textContent = Number.isFinite(item?.value) ? entry.key === 'flow' ? share(item.value) : item.value.toLocaleString(this.en() ? 'en-US' : 'zh-CN', entry.key === 'vol' ? { notation: 'compact', maximumFractionDigits: 2 } : { maximumFractionDigits: 4 }) : '—';
        if (['vwap', 'vol', 'flow'].includes(entry.key) && this.ratio) entry.valueElement.title = this.text('比值图没有可用成交量', 'Volume is unavailable on ratio charts');
      }
    }
    add(key) {
      if (this.instances.length >= 32) return false;
      this.instances.push(instance(key, defaults(key), this.instances.filter(x => x.key === key).length)); this.rebuild(); return true;
    }
    remove(id) { this.instances = this.instances.filter(x => x.id !== id); this.rebuild(); }
    duplicate(id) { const item = this.instances.find(x => x.id === id); if (!item || this.instances.length >= 32) return; const copy = JSON.parse(JSON.stringify(item)); copy.id = uid(); this.instances.push(copy); this.rebuild(); }
    toggle(id) {
      const item = this.instances.find(x => x.id === id); if (!item) return; item.visible = !item.visible;
      const entry = this.entries.find(x => x.id === id); entry.visible = item.visible;
      for (const [field, s] of Object.entries(entry.series)) s.applyOptions({ visible: item.visible && item.styles[field].visible });
      this.save(); this.buildHeaders();
    }
    modal(title) {
      this.dialog?.close();
      const dialog = el('dialog', 'chart-dialog indicator-dialog'), form = el('form'); form.method = 'dialog'; this.dialog = dialog;
      const head = el('div', 'chart-dialog-head'); head.append(el('h2', '', title));
      const close = el('button', 'chart-icon', '×'); close.type = 'button'; close.setAttribute('aria-label', this.text('关闭', 'Close')); close.onclick = () => dialog.close(); head.append(close);
      form.append(head); dialog.append(form); this.root.append(dialog);
      dialog.addEventListener('close', () => { dialog.remove(); if (this.dialog === dialog) this.dialog = null; this.button.focus(); });
      dialog.showModal(); return { dialog, form };
    }
    open() {
      const { dialog, form } = this.modal(this.text('指标', 'Indicators'));
      form.onsubmit = e => e.preventDefault();
      form.append(el('p', 'chart-dialog-note', this.text('点击 ＋ 添加；同一种指标可以反复添加，每条独立设置。', 'Click + to add. Add the same indicator repeatedly with independent settings.')));
      const search = el('input', 'indicator-search'); search.type = 'search'; search.placeholder = this.text('搜索指标，如 EMA、RSI…', 'Search indicators, e.g. EMA, RSI…'); search.setAttribute('aria-label', search.placeholder); const own = this.own?.(() => dialog.close()); if (own) form.append(own); form.append(search);
      const list = el('div', 'indicator-catalog'), count = el('p', 'chart-dialog-note');
      const syncCount = () => { count.textContent = this.text(`已加载 ${this.instances.length} 个指标 · 最多 32 个`, `${this.instances.length} indicators loaded · up to 32`); };
      const rows = [];
      for (const [key, spec] of Object.entries(specs)) {
        if (spec.needs && !this.bars.some(b => Number.isFinite(b[spec.needs]))) continue;      // the data does not carry it
        const row = el('div', 'indicator-catalog-row'), name = el('div'); name.append(el('b', '', spec.name), el('small', '', this.en() ? spec.en : spec.zh));
        const add = el('button', 'chart-add-indicator', '+'); add.type = 'button'; add.setAttribute('aria-label', this.text('添加 ', 'Add ') + spec.name);
        add.onclick = () => { if (!this.add(key)) { count.textContent = this.text('最多同时加载 32 个指标，请先移除部分指标。', 'Up to 32 indicators; remove some before adding more.'); return; } syncCount(); add.classList.remove('added'); requestAnimationFrame(() => add.classList.add('added')); };
        row.append(name, el('span', 'indicator-kind', spec.overlay ? this.text('主图', 'Overlay') : this.text('副图', 'Pane')), add); list.append(row); rows.push([row, `${spec.name} ${spec.zh} ${spec.en}`.toLowerCase()]);
      }
      search.oninput = () => { for (const [row, text] of rows) row.hidden = !text.includes(search.value.trim().toLowerCase()); };
      const foot = el('div', 'chart-dialog-foot'), clear = el('button', 'chart-action', this.text('移除全部指标', 'Remove all indicators')), done = el('button', 'chart-primary', this.text('完成', 'Done'));
      clear.type = done.type = 'button'; clear.onclick = () => { this.instances = []; this.rebuild(); syncCount(); }; done.onclick = () => dialog.close(); foot.append(clear, done); syncCount(); form.append(list, count, foot);
    }
    settings(id) {
      const item = this.instances.find(x => x.id === id); if (!item) return;
      const { dialog, form } = this.modal(this.label(item.key, item.params)), spec = specs[item.key];
      const tabs = el('div', 'chart-settings-tabs'); tabs.setAttribute('role', 'tablist');
      const inputsPanel = el('div', 'indicator-input-panel'), stylesPanel = el('div', 'indicator-style-panel');
      const panels = [inputsPanel, stylesPanel], tabButtons = [];
      for (const [i, name] of [this.text('参数', 'Inputs'), this.text('样式', 'Style')].entries()) {
        const button = el('button', '', name); button.type = 'button'; button.setAttribute('role', 'tab'); button.onclick = () => panels.forEach((p, index) => { p.hidden = i !== index; tabButtons[index].setAttribute('aria-selected', String(i === index)); }); tabs.append(button); tabButtons.push(button);
      }
      inputsPanel.hidden = false; stylesPanel.hidden = true; tabButtons[0].setAttribute('aria-selected', 'true'); tabButtons[1].setAttribute('aria-selected', 'false');
      const params = {};
      for (const [field, value, min, max] of spec.fields) {
        const label = el('label', 'chart-setting-field', fieldNames[field][this.en() ? 1 : 0]), input = el('input'); input.type = 'number'; input.min = min; input.max = max; input.step = ['stdDev', 'multiplier'].includes(field) ? '.1' : '1'; input.value = item.params[field] ?? value; input.setAttribute('aria-label', fieldNames[field][this.en() ? 1 : 0]); label.append(input); inputsPanel.append(label); params[field] = input;
      }
      if (!spec.fields.length) inputsPanel.append(el('p', 'chart-dialog-note', this.text(spec.zh, spec.en)));
      const styleInputs = {};
      const names = { main: this.text('主线', 'Main line'), upper: this.text('上轨', 'Upper band'), lower: this.text('下轨', 'Lower band'), signal: this.text('信号线', 'Signal'), plus: '+DI', minus: '−DI', histogram: this.text('柱状图', 'Histogram') };
      if (item.key === 'vol') names.main = this.text('成交量柱', 'Volume bars'); if (item.key === 'flow') names.main = this.text('净买卖柱', 'Net flow bars');
      for (const field of fieldsFor(item.key)) {
        const old = item.styles[field], row = el('div', 'indicator-style-row'), label = el('label'), visible = el('input'); visible.type = 'checkbox'; visible.checked = old.visible;
        label.append(visible, document.createTextNode(names[field])); visible.setAttribute('aria-label', names[field] + this.text('显示', ' visible')); row.append(label);
        if (SIGNED.has(item.key)) { row.append(el('span', 'chart-dialog-note', this.text('柱子颜色跟随 K 线涨跌色', 'Bar colors follow the candle colors'))); stylesPanel.append(row); styleInputs[field] = { visible }; continue; }
        const applyColor=(key,value)=>{
          old[key]=value;
          const series=this.entries.find(entry=>entry.id===id)?.series[field];
          if(field==='histogram')this.update(this.bars,this.ratio);
          else series?.applyOptions({color:value});
          this.buildHeaders();this.save();
        };
        const color=global.OrangeChartControls.color(field==='histogram'?old.upColor:old.color,names[field]+this.text('颜色',' color'),value=>applyColor(field==='histogram'?'upColor':'color',value));
        row.append(color.field);
        let downColor;
        if (field === 'histogram') { downColor=global.OrangeChartControls.color(old.downColor,this.text('负柱颜色','Negative histogram color'),value=>applyColor('downColor',value));row.append(downColor.field); }
        const width = el('select'); for (const n of [1, 2, 3, 4]) { const option = el('option', '', n + 'px'); option.value = n; width.append(option); } width.value = old.width; width.setAttribute('aria-label', names[field] + this.text('线宽', ' width'));
        const lineStyle = el('select'); for (const [v, label] of [[0, this.text('实线', 'Solid')], [1, this.text('点线', 'Dotted')], [2, this.text('虚线', 'Dashed')]]) { const option = el('option', '', label); option.value = v; lineStyle.append(option); } lineStyle.value = old.lineStyle; lineStyle.setAttribute('aria-label', names[field] + this.text('线型', ' style'));
        if (field !== 'histogram') row.append(width, lineStyle); stylesPanel.append(row); styleInputs[field] = { visible, color, downColor, width, lineStyle };
      }
      const error = el('p', 'chart-form-error'); error.setAttribute('role', 'alert');
      const foot = el('div', 'chart-dialog-foot'), cancel = el('button', 'chart-action', this.text('取消', 'Cancel')), apply = el('button', 'chart-primary', this.text('确定', 'Apply')); cancel.type = 'button'; cancel.onclick = () => dialog.close(); apply.type = 'submit'; foot.append(cancel, apply);
      form.append(tabs, inputsPanel, stylesPanel, error, foot);
      form.onsubmit = event => {
        event.preventDefault(); const next = validate(item.key, Object.fromEntries(Object.entries(params).map(([k, input]) => [k, input.value])));
        if (!next) { error.textContent = this.text('请检查周期范围；MACD 快线必须小于慢线。', 'Check period ranges; MACD fast must be shorter than slow.'); tabButtons[0].click(); return; }
        item.params = next;
        for (const [field, ui] of Object.entries(styleInputs)) Object.assign(item.styles[field], { visible: ui.visible.checked, ...(ui.color ? { color: ui.color.value, width: +ui.width.value, lineStyle: +ui.lineStyle.value } : {}), ...(ui.downColor ? { upColor: ui.color.value, downColor: ui.downColor.value } : {}) });
        this.rebuild(); dialog.close();
      };
    }
  };
})(typeof window === 'undefined' ? globalThis : window);
