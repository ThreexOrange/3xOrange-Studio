/* Chart settings dialog: "Scales and lines" and "Canvas" tabs.
 * The dialog only edits a flat value object; the chart applies and stores it. */
(() => {
  'use strict';
  const LINE_STYLES = [[0, '实线', 'Solid'], [2, '虚线', 'Dashed'], [1, '点线', 'Dotted'], [3, '长虚线', 'Large dashed']];
  const WIDTHS = [1, 2, 3, 4].map(n => [n, n + 'px', n + 'px']);
  const TABS = [
    { id: 'scales', zh: '坐标和线条', en: 'Scales and lines', sections: [
      { zh: '价格坐标', en: 'Price scale', rows: [
        { zh: '刻度模式', en: 'Scale mode', controls: [{ key: 'mode', type: 'select', options: [
          ['Normal', '常规', 'Regular'], ['Percentage', '百分比', 'Percentage'], ['IndexedTo100', '基准 100', 'Indexed to 100'], ['Logarithmic', '对数', 'Logarithmic']] }] },
        { zh: '坐标位置', en: 'Scale placement', controls: [{ key: 'side', type: 'select', options: [['right', '右侧', 'Right'], ['left', '左侧', 'Left']] }] },
        { zh: '翻转价格坐标', en: 'Invert scale', check: 'invert' },
        { zh: '仅用 K 线计算自动缩放', en: 'Auto scale price series only', check: 'priceOnly' },
        { zh: '锁定价格与 K 线比例', en: 'Lock price to bar ratio', check: 'ratio', disabled: v => v.mode !== 'Normal' || !v.ratioAvailable }
      ] },
      { zh: '价格标签和线条', en: 'Price labels and lines', rows: [
        { zh: '最新价格标签', en: 'Last price label', check: 'label' },
        { zh: '最新价格线', en: 'Last price line', check: 'line', controls: [
          { key: 'lineColor', type: 'color', zh: '价格线颜色', en: 'Price line color' },
          { key: 'lineStyle', type: 'select', options: LINE_STYLES, zh: '价格线样式', en: 'Price line style' },
          { key: 'lineWidth', type: 'select', options: WIDTHS, zh: '价格线粗细', en: 'Price line width' }] },
        { zh: '加号按钮（添加水平线）', en: 'Plus button (add horizontal line)', check: 'plus' }
      ] }
    ] },
    { id: 'canvas', zh: '版面', en: 'Canvas', sections: [
      { zh: '图表基本样式', en: 'Chart basic styles', rows: [
        { zh: '背景', en: 'Background', controls: [{ key: 'background', type: 'color', zh: '背景颜色', en: 'Background color' }] },
        { zh: '网格线', en: 'Grid lines', controls: [
          { key: 'gridMode', type: 'select', zh: '网格线', en: 'Grid lines', options: [['both', '垂直和水平', 'Vert and horz'], ['vert', '仅垂直', 'Vert only'], ['horz', '仅水平', 'Horz only'], ['none', '无', 'None']] },
          { key: 'gridColor', type: 'color', zh: '网格线颜色', en: 'Grid color', disabled: v => v.gridMode === 'none' }] },
        { zh: '窗格分隔线', en: 'Pane separators', controls: [{ key: 'separator', type: 'color', zh: '窗格分隔线颜色', en: 'Pane separator color' }] },
        { zh: '十字光标', en: 'Crosshair', check: 'crosshair', controls: [
          { key: 'crosshairColor', type: 'color', zh: '十字光标颜色', en: 'Crosshair color' },
          { key: 'crosshairStyle', type: 'select', options: LINE_STYLES, zh: '十字光标样式', en: 'Crosshair style' }] }
      ] },
      { zh: 'K 线', en: 'Candles', rows: [
        { zh: '上涨', en: 'Up', controls: [{ key: 'up', type: 'color', zh: '上涨 K 线颜色', en: 'Up candle color' }] },
        { zh: '下跌', en: 'Down', controls: [{ key: 'down', type: 'color', zh: '下跌 K 线颜色', en: 'Down candle color' }] },
        { zh: '边框', en: 'Borders', check: 'candleBorder' },
        { zh: '影线', en: 'Wick', check: 'wick' }
      ] },
      { zh: '坐标', en: 'Scales', rows: [
        { zh: '文字', en: 'Text', controls: [
          { key: 'textColor', type: 'color', zh: '坐标文字颜色', en: 'Scale text color' },
          { key: 'fontSize', type: 'select', zh: '坐标文字大小', en: 'Scale font size', options: [10, 11, 12, 13, 14, 16].map(n => [n, String(n), String(n)]) }] },
        { zh: '坐标线', en: 'Scale lines', check: 'scaleBorder', controls: [{ key: 'scaleBorderColor', type: 'color', zh: '坐标线颜色', en: 'Scale line color' }] }
      ] },
      { zh: '边距', en: 'Margins', rows: [
        { zh: '上边距', en: 'Top', controls: [{ key: 'marginTop', type: 'number', min: 0, max: 40, unit: '%', zh: '上边距', en: 'Top margin' }] },
        { zh: '下边距', en: 'Bottom', controls: [{ key: 'marginBottom', type: 'number', min: 0, max: 60, unit: '%', zh: '下边距', en: 'Bottom margin' }] },
        { zh: '右侧留白', en: 'Right', controls: [{ key: 'rightOffset', type: 'number', min: 0, max: 100, unit: 'bars', zh: '右侧留白', en: 'Right margin' }] }
      ] }
    ] }
  ];
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  let tabMemory = 'scales';
  try { const saved = localStorage.getItem('3xorange-chart-settings-tab'); if (TABS.some(t => t.id === saved)) tabMemory = saved; } catch {}

  /* options: { host, lang(), tab, values(), colors(), defaults(), change(patch), focus } */
  function open({ host, lang, tab, values, colors, defaults, change, focus }) {
    const tr = (zh, en) => lang() === 'en' ? en : zh;
    const snapshot = values();
    const dialog = el('dialog', 'chart-dialog chart-settings'), form = el('form');
    form.method = 'dialog';
    const head = el('div', 'chart-dialog-head'), title = el('h2', '', tr('图表设置', 'Chart settings'));
    title.id = 'chart-settings-title'; dialog.setAttribute('aria-labelledby', title.id);
    const close = el('button', 'chart-icon', '×'); close.type = 'button'; close.setAttribute('aria-label', tr('关闭', 'Close'));
    head.append(title, close);
    const nav = el('div', 'chart-settings-tabs'); nav.setAttribute('role', 'tablist');
    const panels = el('div', 'chart-settings-panels');
    const syncers = [];
    let active = TABS.some(t => t.id === tab) ? tab : tabMemory;
    const tabButtons = new Map(), tabPanels = new Map();
    const current = () => values();
    function sync() { const v = current(); for (const fn of syncers) fn(v); }
    function control(spec) {
      const label = tr(spec.zh || '', spec.en || '');
      if (spec.type === 'color') {
        const picker = window.OrangeChartControls.color(current()[spec.key] || colors()[spec.key], label, value => { change({ [spec.key]: value }); sync(); });
        return { node: picker.field, sync: v => picker.set(v[spec.key] || colors()[spec.key]), setDisabled: d => { picker.button.disabled = d; if (d) picker.close(); } };
      }
      if (spec.type === 'select') {
        const select = el('select');
        if (label) select.setAttribute('aria-label', label);
        for (const [value, zh, en] of spec.options) { const option = el('option', '', tr(zh, en)); option.value = String(value); select.append(option); }
        select.onchange = () => {
          const raw = spec.options.find(([value]) => String(value) === select.value)?.[0];
          change({ [spec.key]: raw }); sync();
        };
        return { node: select, sync: v => { select.value = String(v[spec.key]); }, setDisabled: d => { select.disabled = d; } };
      }
      const wrap = el('span', 'chart-settings-number'), input = el('input');
      input.type = 'number'; input.min = spec.min; input.max = spec.max; input.step = 1; input.inputMode = 'numeric';
      input.setAttribute('aria-label', label);
      const commit = () => {
        const n = Math.round(Number(input.value));
        if (input.value === '' || !Number.isFinite(n)) return;
        const clamped = Math.max(spec.min, Math.min(spec.max, n));
        change({ [spec.key]: clamped }); sync();
      };
      input.oninput = commit; input.onchange = () => { commit(); input.value = current()[spec.key]; };
      wrap.append(input, el('small', '', spec.unit === 'bars' ? tr('根 K 线', 'bars') : spec.unit));
      return { node: wrap, sync: v => { if (document.activeElement !== input) input.value = v[spec.key]; }, setDisabled: d => { input.disabled = d; } };
    }
    for (const page of TABS) {
      const button = el('button', 'chart-settings-tab', tr(page.zh, page.en)); button.type = 'button';
      button.id = 'chart-settings-tab-' + page.id; button.setAttribute('role', 'tab');
      button.onclick = () => select(page.id, true);
      button.onkeydown = e => {
        if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        const ids = TABS.map(t => t.id), next = ids[(ids.indexOf(page.id) + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : ids.length - 1)) % ids.length];
        select(next, true); tabButtons.get(next).focus();
      };
      nav.append(button); tabButtons.set(page.id, button);
      const panel = el('div', 'chart-settings-panel'); panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', button.id);
      for (const section of page.sections) {
        panel.append(el('h3', 'chart-settings-section', tr(section.zh, section.en)));
        for (const row of section.rows) {
          const line = el('div', 'chart-settings-row'), name = el(row.check ? 'label' : 'span', 'chart-settings-name');
          let checkbox;
          if (row.check) {
            checkbox = el('input'); checkbox.type = 'checkbox';
            checkbox.onchange = () => { change({ [row.check]: checkbox.checked }); sync(); };
            name.append(checkbox);
          }
          name.append(el('span', '', tr(row.zh, row.en)));
          line.append(name);
          const controls = (row.controls || []).map(spec => ({ spec, ...control(spec) }));
          if (controls.length) { const box = el('span', 'chart-settings-controls'); box.append(...controls.map(c => c.node)); line.append(box); }
          syncers.push(v => {
            const rowDisabled = !!row.disabled?.(v);
            if (checkbox) { checkbox.checked = !!v[row.check]; checkbox.disabled = rowDisabled; }
            line.classList.toggle('disabled', rowDisabled);
            for (const c of controls) { c.sync(v); c.setDisabled(rowDisabled || (row.check && !v[row.check]) || !!c.spec.disabled?.(v)); }
          });
          panel.append(line);
        }
      }
      panels.append(panel); tabPanels.set(page.id, panel);
    }
    function select(id, remember) {
      active = id;
      for (const [key, button] of tabButtons) {
        const on = key === id;
        button.setAttribute('aria-selected', String(on)); button.tabIndex = on ? 0 : -1; tabPanels.get(key).hidden = !on;
      }
      if (remember) { tabMemory = id; try { localStorage.setItem('3xorange-chart-settings-tab', id); } catch {} }
    }
    const body = el('div', 'chart-settings-body'); body.append(nav, panels);
    const foot = el('div', 'chart-dialog-foot'), reset = el('button', 'chart-action', tr('恢复默认', 'Reset to defaults'));
    const actions = el('span', 'chart-settings-actions'), cancel = el('button', 'chart-action', tr('取消', 'Cancel')), ok = el('button', 'chart-primary', tr('确定', 'Ok'));
    reset.type = cancel.type = 'button'; ok.type = 'submit';
    reset.onclick = () => { change(defaults()); sync(); };
    let kept = false;
    const dismiss = () => dialog.close();
    close.onclick = cancel.onclick = dismiss;
    form.onsubmit = e => { e.preventDefault(); kept = true; dialog.close(); };
    actions.append(cancel, ok); foot.append(reset, actions);
    form.append(head, body, foot); dialog.append(form);
    dialog.addEventListener('close', () => {
      if (!kept) change(snapshot);
      dialog.remove(); focus?.focus({ preventScroll: true });
    }, { once: true });
    host.append(dialog);
    select(active, false); sync();
    dialog.showModal();
    tabButtons.get(active).focus();
    return dialog;
  }
  window.OrangeChartSettings = { open, tabs: TABS.map(t => t.id) };
})();
