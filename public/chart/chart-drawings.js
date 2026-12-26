/* 3xOrange drawing tools, built on the public Lightweight Charts primitive API.
 * Anchors are real UTC timestamps and prices, never screen pixels or shifted dates. */
(function (global) {
  'use strict';
  // Several charts can be open at once: ids, listeners and storage belong to one instance.
  let serial = 0;
  const tools = [
    ['select', '↖', '选择 / 移动', 'Select / move', 0], ['trend', '╱', '趋势线', 'Trend line', 2],
    ['ray', '↗', '射线', 'Ray', 2], ['extended', '⤢', '延长线', 'Extended line', 2],
    ['horizontal', '━', '水平线', 'Horizontal line', 1], ['horizontalRay', '⟶', '水平射线', 'Horizontal ray', 1], ['vertical', '┃', '垂直线', 'Vertical line', 1],
    ['channel', '∥', '平行通道', 'Parallel channel', 3], ['rectangle', '▭', '矩形', 'Rectangle', 2],
    ['ellipse', '◯', '椭圆', 'Ellipse', 2], ['triangle', '△', '三角形', 'Triangle', 3],
    ['arrow', '➚', '箭头', 'Arrow', 2], ['brush', '〰', '自由画笔', 'Freehand brush', 0], ['path', '⌁', '路径', 'Path', 0],
    ['text', 'T', '文字', 'Text', 1], ['fib', '≋', '斐波那契回撤', 'Fibonacci retracement', 2],
    ['fibext', '≡', '斐波那契扩展', 'Fibonacci extension', 3],
    ['longPosition', '↗', '多头仓位', 'Long position', 2], ['shortPosition', '↘', '空头仓位', 'Short position', 2],
    ['measure', '↔', '时间和价格范围', 'Date and price range', 2]
  ];
  const types = new Set(tools.map(t => t[0]));
  const toolGroups = [
    { id: 'lines', zh: '线条工具', en: 'Trend line tools', sections: [
      { zh: '线', en: 'Lines', types: ['trend','ray','extended','horizontal','horizontalRay','vertical'] },
      { zh: '通道', en: 'Channels', types: ['channel'] }
    ] },
    { id: 'fibonacci', zh: '斐波那契工具', en: 'Fibonacci tools', sections: [{ zh: '斐波那契', en: 'Fibonacci', types: ['fib','fibext'] }] },
    { id: 'prediction', zh: '预测与测量', en: 'Prediction and measurement', sections: [
      { zh: '仓位', en: 'Positions', types: ['longPosition','shortPosition'] },
      { zh: '测量', en: 'Measurement', types: ['measure'] }
    ] },
    { id: 'shapes', zh: '画笔、箭头和图形', en: 'Brushes, arrows and shapes', sections: [
      { zh: '画笔与箭头', en: 'Brushes and arrows', types: ['brush','arrow','path'] },
      { zh: '几何图形', en: 'Geometric shapes', types: ['rectangle','ellipse','triangle'] }
    ] },
    { id: 'annotations', zh: '文字与标注', en: 'Text and annotations', sections: [{ zh: '标注', en: 'Annotations', types: ['text'] }] }
  ];
  const clone = data => JSON.parse(JSON.stringify(data));
  const finitePoint = p => p && Number.isFinite(p.time) && Number.isFinite(p.price) && Math.abs(p.time) < 1e12 && Math.abs(p.price) < 1e15;
  const isPosition = type => type === 'longPosition' || type === 'shortPosition';
  function positionMetrics(obj) {
    if (!isPosition(obj.type) || obj.points.length !== 3 || !obj.points.every(finitePoint)) return null;
    const [entry, target, stop] = obj.points, direction = obj.type === 'longPosition' ? 1 : -1;
    const reward = (target.price - entry.price) * direction, risk = (entry.price - stop.price) * direction;
    return reward > 0 && risk > 0 && target.time !== entry.time && stop.time === target.time ? { entry: entry.price, target: target.price, stop: stop.price, reward, risk, ratio: reward / risk, direction } : null;
  }
  function initialPosition(type, points, step) {
    const [entry, end] = points, direction = type === 'longPosition' ? 1 : -1;
    const distance = Math.abs(end.price - entry.price) || Math.max(Math.abs(entry.price) * .01, .000001);
    const time = end.time === entry.time ? entry.time + step * 8 : end.time;
    return [{ ...entry }, { time, price: entry.price + direction * distance }, { time, price: entry.price - direction * distance }];
  }
  function positionAnchor(obj, index, point) {
    const points = obj.points.map(p => ({ ...p })); points[index] = point;
    if (index === 1 || index === 2) { points[1].time = point.time; points[2].time = point.time; }
    return positionMetrics({ ...obj, points }) ? points : null;
  }
  const rectangleCornerIndices=[[0,0],[1,0],[1,1],[0,1]];
  function rectangleCorners(points) {
    return rectangleCornerIndices.map(([x,y])=>({x:points[x].x,y:points[y].y}));
  }
  function resizeRectangle([a,b], corner, point) {
    const [timeIndex,priceIndex]=rectangleCornerIndices[corner];
    const points=[{...a},{...b}];
    points[timeIndex].time=point.time;points[priceIndex].price=point.price;
    return points;
  }
  function squareCorner(anchor, point, {width,height}) {
    const dx=point.x-anchor.x,dy=point.y-anchor.y;
    const side=Math.min(Math.max(Math.abs(dx),Math.abs(dy)),dx<0?anchor.x:width-anchor.x,dy<0?anchor.y:height-anchor.y);
    return {x:anchor.x+(dx<0?-side:side),y:anchor.y+(dy<0?-side:side)};
  }
  function rangeMetrics(points, bars, step) {
    const [a, b] = points, change = b.price - a.price;
    return { change, percent: a.price ? change / Math.abs(a.price) * 100 : null,
      bars: Math.abs(Math.round(timeIndex(bars, b.time, step) - timeIndex(bars, a.time, step))), seconds: Math.abs(b.time - a.time) };
  }
  const distance = (p, a, b, min = 0, max = 1) => {
    const dx = b.x - a.x, dy = b.y - a.y, d = dx * dx + dy * dy;
    const t = d ? Math.max(min, Math.min(max, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  function timeIndex(bars, time, step) {
    if (!bars.length) return null;
    const utc = b => b.utcTime ?? b.time;
    if (time <= utc(bars[0])) return (time - utc(bars[0])) / step;
    if (time >= utc(bars.at(-1))) return bars.length - 1 + (time - utc(bars.at(-1))) / step;
    let lo = 0, hi = bars.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (utc(bars[m]) <= time) lo = m; else hi = m; }
    return lo + (time - utc(bars[lo])) / (utc(bars[hi]) - utc(bars[lo]));
  }
  function indexTime(bars, index, step) {
    if (!bars.length || !Number.isFinite(index)) return null;
    const utc = b => b.utcTime ?? b.time;
    if (index <= 0) return utc(bars[0]) + index * step;
    if (index >= bars.length - 1) return utc(bars.at(-1)) + (index - bars.length + 1) * step;
    const i = Math.floor(index); return utc(bars[i]) + (index - i) * (utc(bars[i + 1]) - utc(bars[i]));
  }
  function validObjects(data) {
    return Array.isArray(data) ? data.slice(0, 200).filter(o => o && types.has(o.type) && o.type !== 'select' && typeof o.id === 'string' && Array.isArray(o.points) && o.points.length >= (['brush','path'].includes(o.type) ? 2 : tools.find(t => t[0] === o.type)[4]) && o.points.length <= 1000 && o.points.every(finitePoint) && (!isPosition(o.type) || positionMetrics(o))).map(o => ({
      id: o.id.slice(0, 100), type: o.type, points: o.points.map(p => ({ time: p.time, price: p.price })),
      color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#ffb05e', width: [1, 2, 3, 4].includes(o.width) ? o.width : 2,
      locked: !!o.locked, fillOpacity: Number.isFinite(o.fillOpacity) ? Math.max(0, Math.min(0.8, o.fillOpacity)) : .12, levels: Array.isArray(o.levels) ? o.levels.filter(x => Number.isFinite(x) && Math.abs(x) <= 10).slice(0, 20) : undefined, dashed: !!o.dashed, text: String(o.text || '').slice(0, 240)
    })) : [];
  }
  // Lightweight Charts 5.2 accepts integer indexes only and rounds the inverse.
  // Interpolate between adjacent integer coordinates to retain sub-bar anchors.
  function logicalCoordinate(scale, index) {
    if (!Number.isFinite(index)) return null;
    const lo = Math.floor(index), a = scale.logicalToCoordinate(lo), b = scale.logicalToCoordinate(lo + 1);
    return Number.isFinite(a) && Number.isFinite(b) && a !== b ? a + (index - lo) * (b - a) : null;
  }
  function coordinateLogical(scale, x) {
    if (!Number.isFinite(x)) return null;
    const index = scale.coordinateToLogical(x);
    if (!Number.isFinite(index)) return null;
    const base = Math.floor(index), a = scale.logicalToCoordinate(base), b = scale.logicalToCoordinate(base + 1);
    return Number.isFinite(a) && Number.isFinite(b) && a !== b ? base + (x - a) / (b - a) : null;
  }
  function drawingOrder(objects, selected) {
    const obj = objects.find(o => o.id === selected);
    return obj ? [...objects.filter(o => o !== obj), obj] : [...objects];
  }
  // What another chart has just done to the shared drawings (`before` → `after`), applied to a snapshot
  // kept for undo: undo in this chart takes back only what was done in this chart.
  function follow(snapshot, before, after) {
    const was = new Map(before.map(o => [o.id, JSON.stringify(o)])), now = new Map(after.map(o => [o.id, o]));
    const changed = o => was.has(o.id) && now.has(o.id) && was.get(o.id) !== JSON.stringify(now.get(o.id));
    return clone([
      ...snapshot.filter(o => now.has(o.id) || !was.has(o.id)).map(o => changed(o) ? now.get(o.id) : o),
      ...after.filter(o => !was.has(o.id) && !snapshot.some(x => x.id === o.id))
    ]);
  }
  global.OrangeDrawingMath = { timeIndex, indexTime, validObjects, follow, distance, logicalCoordinate, coordinateLogical, drawingOrder, positionMetrics, initialPosition, positionAnchor, rangeMetrics, rectangleCorners, resizeRectangle, squareCorner };
  if (!global.document) return;
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const icons = {
    select: '<path d="M12 2v7m0 6v7M2 12h7m6 0h7"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
    trend: '<path d="m5 19 14-14"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>',
    ray: '<path d="m5 19 16-16m-6 0h6v6"/><circle cx="4" cy="20" r="2"/>',
    extended: '<path d="M2 22 22 2M2 16v6h6M16 2h6v6"/><circle cx="8" cy="16" r="1.8" fill="var(--chart-menu-surface,var(--chart-surface))"/><circle cx="16" cy="8" r="1.8" fill="var(--chart-menu-surface,var(--chart-surface))"/>',
    horizontalRay: '<path d="M5 12h17m-5-5 5 5-5 5"/><circle cx="3" cy="12" r="2"/>',
    horizontal: '<path d="M2 12h8m4 0h8"/><circle cx="12" cy="12" r="2"/>',
    vertical: '<path d="M12 2v8m0 4v8"/><circle cx="12" cy="12" r="2"/>',
    channel: '<path d="m3 15 12-12M9 21 21 9m-15 9 12-12"/><circle cx="3" cy="15" r="1.5"/><circle cx="15" cy="3" r="1.5"/><circle cx="9" cy="21" r="1.5"/><circle cx="21" cy="9" r="1.5"/>',
    fib: '<path d="M3 4h18M3 9h14M3 14h18M3 20h18m1-16L3 20"/><circle cx="3" cy="20" r="1.5"/><circle cx="21" cy="4" r="1.5"/>',
    fibext: '<path d="m3 19 7-8 5 4 6-12M12 4h10M10 9h12M15 15h7M3 21h19"/><circle cx="3" cy="19" r="1.5"/><circle cx="10" cy="11" r="1.5"/><circle cx="15" cy="15" r="1.5"/>',
    brush: '<path d="M10 11 18.3 3a2 2 0 0 1 2.8 2.8L13 14m-3-3 3 3m-5 0 2-3m3 3-3 2"/><path d="M10 16c0 3.5-3 5-7.5 5.5 1.2-1.1 1.8-2.2 2-3.7.2-2.4 2.8-4 4.7-2.7.4.2.6.5.8.9Z" fill="currentColor" stroke="none"/>',
    path: '<path d="m3 17 6-11 6 8 6-10m-5 0h5v5"/><circle cx="3" cy="17" r="1.5"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="14" r="1.5"/>',
    arrow: '<path d="m4 20 15-15M10 5h9v9" stroke-width="2.6"/>',
    rectangle: '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 4v2m16-2v2M4 18v2m16-2v2" stroke-width="3.4"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/><circle cx="4" cy="8" r="1.3" fill="currentColor"/><circle cx="20" cy="16" r="1.3" fill="currentColor"/>',
    triangle: '<path d="m12 3 9 17H3Z"/><circle cx="12" cy="3" r="1.2" fill="currentColor"/><circle cx="21" cy="20" r="1.2" fill="currentColor"/><circle cx="3" cy="20" r="1.2" fill="currentColor"/>',
    text: '<path d="M4 6V3h16v3M12 3v18m-4 0h8"/>',
    measure: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="2 2"/><path d="M4 12h16M12 4v16m-3-9 3-3 3 3m-3 5-3-3m7-4 3 3-3 3M8 9l-3 3 3 3"/>',
    longPosition: '<path d="M4 4h16v9H4Z" fill="currentColor" fill-opacity=".16"/><path d="M4 13h16v7H4ZM4 13h16M9 10l3-3 3 3m-3-3v9"/>',
    shortPosition: '<path d="M4 11h16v9H4Z" fill="currentColor" fill-opacity=".16"/><path d="M4 4h16v7H4ZM4 11h16M9 14l3 3 3-3m-3-6v9"/>',
    magnet: '<path d="M4 3v10a8 8 0 0 0 16 0V3h-5v10a3 3 0 0 1-6 0V3ZM4 8h5m6 0h5"/>',
    keep: '<path d="m3 15 10-10 5 5L8 20H3Zm8-8 5 5M15 3h6v6m0-6-3 3M15 21h6v-6"/>',
    undo: '<path d="M8 5 3 10l5 5M3 10h10a7 7 0 0 1 7 7v3"/>',
    redo: '<path d="m16 5 5 5-5 5m5-5H11a7 7 0 0 0-7 7v3"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0M12 14v3"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="m3 3 18 18M10 5a12 12 0 0 1 12 7 17 17 0 0 1-4 5M6 6a17 17 0 0 0-4 6s4 7 10 7a13 13 0 0 0 4-1m-6-8a3 3 0 0 0 4 4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1 1 3-3 2 3 2-1 3 3 1 1 3 3-1 3 1 1-3 3-1-1-3 3-2-3-2 1-3-3-1-1-3-3 1Z"/>'
  };
  const setIcon = (button, name) => { button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'; };
  global.OrangeDrawings = class {
    constructor({ chart, series, container, root, language, storage = global.localStorage }) {
      Object.assign(this, { chart, series, container, root, language, storage });
      this.serial = ++serial; this.scope = new AbortController();
      this.objects = []; this.bars = []; this.axisBars = []; this.step = 3600; this.mode = 'select'; this.color = '#ffb05e'; this.width = 2; this.dashed = false;
      this.selected = null; this.draft = null; this.drag = null; this.locked = false; this.hidden = false; this.undoStack = []; this.redoStack = []; this.key = null;
      this.focused = false; this.frame = null; this.requestUpdate = () => {};
      this.renderer = { draw: target => target.useMediaCoordinateSpace(scope => this.draw(scope.context, scope.mediaSize)) };
      this.view = { zOrder: () => 'top', renderer: () => this.renderer };
      this.primitive = { attached: ({ requestUpdate }) => { this.requestUpdate = requestUpdate; }, detached: () => { this.requestUpdate = () => {}; }, paneViews: () => [this.view] };
      this.series.attachPrimitive(this.primitive);
      this.buildToolbar(); this.bind(); this.translate();
    }
    en() { return this.language() === 'en'; }
    text(zh, en) { return this.en() ? en : zh; }
    active() { return this.root.isConnected && this.root.offsetParent !== null; }
    repaint() { this.requestUpdate(); }
    buildToolbar() {
      this.rail = this.root.querySelector('[data-drawing-tools]'); this.buttons = new Map(); this.toolLabels = new Map(); this.groupButtons = new Map();
      this.toolMenu = el('div', 'drawing-tool-menu'); this.toolMenu.id = 'chart-drawing-tool-menu-' + this.serial; this.toolMenu.hidden = true;
      this.toolMenu.setAttribute('role', 'menu'); document.body.append(this.toolMenu);
      for (const [type] of tools) {
        const b = el('button', 'drawing-tool'); b.type = 'button'; b.dataset.tool = type; setIcon(b, type);
        b.onclick = () => { this.setMode(type); const group=toolGroups.find(g=>g.sections.some(s=>s.types.includes(type))); if(group)this.groupButtons.get(group.id).main.focus({preventScroll:true}); };
        this.buttons.set(type,b);
      }
      this.rail.append(this.buttons.get('select'));
      for(const group of toolGroups){
        const wrapper=el('div','drawing-tool-group'),main=el('button','drawing-tool'),toggle=el('button','drawing-tool-expand');
        main.type=toggle.type='button';main.dataset.toolGroup=group.id;toggle.dataset.toolExpand=group.id;setIcon(toggle,'chevron');
        toggle.setAttribute('aria-haspopup','menu');toggle.setAttribute('aria-controls',this.toolMenu.id);toggle.setAttribute('aria-expanded','false');
        const record={...group,main,toggle,selected:group.sections[0].types[0]};this.groupButtons.set(group.id,record);
        main.onclick=()=>this.setMode(record.selected);toggle.onclick=()=>this.openToolMenu(group.id);
        toggle.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();this.openToolMenu(group.id,true);}};
        wrapper.append(main,toggle);this.rail.append(wrapper);
        for(const section of group.sections)for(const type of section.types){
          const b=this.buttons.get(type),label=el('span','drawing-tool-name');b.className='drawing-tool-item';b.setAttribute('role','menuitemradio');b.append(label);
          this.toolLabels.set(type,label);
        }
      }
      this.toolMenu.addEventListener('keydown',e=>{
        const items=[...this.toolMenu.querySelectorAll('[role=menuitemradio]')],index=items.indexOf(document.activeElement);
        if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();items[e.key==='Home'?0:e.key==='End'?items.length-1:(index+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.closeToolMenu(true);}
        if(e.key==='Tab')this.closeToolMenu(true);
      });
      const { signal } = this.scope;
      document.addEventListener('pointerdown',e=>{if(!this.toolMenu.hidden&&!this.toolMenu.contains(e.target)&&!this.rail.contains(e.target))this.closeToolMenu();},{signal});
      window.addEventListener('scroll',e=>{if(!(e.target instanceof Node)||!this.toolMenu.contains(e.target))this.closeToolMenu();},{capture:true,signal});
      window.addEventListener('resize',()=>this.closeToolMenu(),{signal});
      const actions = this.root.querySelector('[data-chart-actions]'); this.actionButtons = {};
      for (const [key, icon, callback] of [
        ['undo', '↶', () => this.history(-1)], ['redo', '↷', () => this.history(1)], ['clear', '⌧', () => this.confirmClear()]
      ]) { const b = el('button', 'chart-icon', icon); b.type = 'button'; b.onclick = callback; actions.append(b); this.actionButtons[key] = b; if(key!=='clear')setIcon(b,key); }
      const divider = el('span', 'drawing-rail-divider'); this.rail.append(divider);
      for (const [key, icon, callback] of [
        ['magnet', '⌁', () => { this.magnet = !this.magnet; this.translate(); }],
        ['keep', '↻', () => { this.keepDrawing = !this.keepDrawing; this.translate(); }],
        ['lock', '🔒', () => { this.locked = !this.locked; this.cancel(); this.translate(); }],
        ['hide', '◉', () => { this.hidden = !this.hidden; this.cancel(); this.translate(); this.repaint(); }]
      ]) { const b = el('button', 'drawing-tool rail-option', icon); b.type = 'button'; b.onclick = callback; setIcon(b,key==='hide'?'eye':key); this.rail.append(b); this.actionButtons[key] = b; }
      this.rail.append(el('span','drawing-rail-divider'),this.actionButtons.clear);this.actionButtons.clear.className='drawing-tool rail-option';
      this.floating = el('div', 'drawing-floating'); this.floating.hidden = true; this.floating.setAttribute('role', 'toolbar'); this.floating.dataset.drawingFloating = '';
      this.floatTitle = el('span', 'drawing-floating-title');
      this.colorInput = global.OrangeChartControls.color(this.color,this.text('画线颜色','Drawing color'),color=>{this.color=color;this.changeStyle({color});});
      this.widthInput = el('select'); for (const n of [1, 2, 3, 4]) { const opt = el('option', '', n + 'px'); opt.value = n; this.widthInput.append(opt); } this.widthInput.value = 2;
      this.widthInput.onchange = () => { this.width = +this.widthInput.value; this.changeStyle({ width: this.width }); };
      this.dashButton = el('button', 'chart-icon', '┄'); this.dashButton.type = 'button'; this.dashButton.onclick = () => { const obj = this.selectedObject(); this.dashed = !(obj ? obj.dashed : this.dashed); this.changeStyle({ dashed: this.dashed }); this.translate(); };
      this.floatButtons = {};
      this.floating.append(this.floatTitle, this.colorInput.field, this.widthInput, this.dashButton);
      for (const [key, icon, callback] of [
        ['copy', '⧉', () => this.duplicateSelected()], ['settings', '⚙', () => this.openSettings()], ['lock', '🔒', () => this.toggleObjectLock()], ['delete', '⌫', () => this.removeSelected()]
      ]) { const b = el('button', 'chart-icon', icon); b.type = 'button'; b.onclick = callback; this.floating.append(b); this.floatButtons[key] = b; }
      setIcon(this.actionButtons.clear, 'trash'); this.clearLabel = el('span', 'chart-clear-label'); this.clearLabel.hidden=true; this.actionButtons.clear.append(this.clearLabel);
      for (const [key, name] of [['delete', 'trash'], ['copy', 'copy'], ['lock', 'lock'], ['settings', 'settings']]) setIcon(this.floatButtons[key], name);
      this.floating.addEventListener('mousedown', e => e.stopPropagation()); document.body.append(this.floating);
      this.contextMenu = el('div', 'drawing-context-menu'); this.contextMenu.hidden = true; this.contextMenu.addEventListener('mousedown', e => e.stopPropagation()); document.body.append(this.contextMenu);
      for (const [zh, en, callback] of [['重置视图', 'Reset view', () => this.root.dispatchEvent(new Event('chart:reset-view'))], ['清空当前标的画线', 'Clear drawings for this symbol', () => this.confirmClear()], ['更多设置…', 'Settings…', () => this.root.dispatchEvent(new Event('chart:settings'))]]) {
        const b = el('button', '', this.text(zh, en)); b.type = 'button'; b.onclick = () => { this.contextMenu.hidden = true; callback(); }; this.contextMenu.append(b);
      }
      this.status = this.root.querySelector('[data-drawing-status]'); this.storageStatus = this.root.querySelector('[data-drawing-save]');
      this.finishPathButton = el('button', 'chart-action'); this.finishPathButton.type = 'button'; this.finishPathButton.hidden = true;
      this.finishPathButton.dataset.drawingFinish = ''; this.finishPathButton.onclick = () => this.finishPath();
      this.status.after(this.finishPathButton);
    }
    closeToolMenu(restoreFocus=false){
      if(!this.openGroup)return;
      const group=this.groupButtons.get(this.openGroup);this.openGroup=null;this.toolMenu.hidden=true;group.toggle.setAttribute('aria-expanded','false');
      if(restoreFocus)group.toggle.focus({preventScroll:true});
    }
    openToolMenu(id,keyboard=false){
      if(!this.active())return;
      if(this.openGroup===id){this.closeToolMenu(true);return;}
      this.closeToolMenu();const group=this.groupButtons.get(id);this.openGroup=id;this.toolMenu.replaceChildren();
      for(const section of group.sections){
        const heading=el('div','drawing-tool-heading',this.text(section.zh,section.en));this.toolMenu.append(heading);
        for(const type of section.types)this.toolMenu.append(this.buttons.get(type));
      }
      this.toolMenu.setAttribute('aria-label',this.text(group.zh,group.en));this.toolMenu.hidden=false;group.toggle.setAttribute('aria-expanded','true');
      const anchor=group.toggle.getBoundingClientRect(),bounds=this.toolMenu.getBoundingClientRect();
      const left=anchor.right+bounds.width+12<=innerWidth?anchor.right+8:Math.max(8,anchor.left-bounds.width-8);
      this.toolMenu.style.left=Math.min(left,Math.max(8,innerWidth-bounds.width-8))+'px';
      this.toolMenu.style.top=Math.max(8,Math.min(anchor.top,innerHeight-bounds.height-8))+'px';
      (this.buttons.get(group.selected)||this.toolMenu.querySelector('button')).focus({preventScroll:true});
    }
    selectedObject() { return this.objects.find(o => o.id === this.selected); }
    selectObject(obj) {
      this.selected = obj?.id || null;
      if (obj && this.objects.at(-1) !== obj) {
        this.objects = drawingOrder(this.objects, obj.id);
        this.save();
      }
      this.translate(); this.repaint();
    }
    canEdit(obj = this.selectedObject()) { return !!obj && !this.locked && !obj.locked; }
    // Anchors appear on hover so a drawing can be moved or reshaped without clicking it first.
    showsHandles(obj) { return (obj.id === this.selected || obj.id === this.hovered) && this.canEdit(obj); }
    cursor(value = '') {
      this.container.style.setProperty('--drawing-cursor', value || 'crosshair');
      if (value) this.container.dataset.drawingCursor = value; else delete this.container.dataset.drawingCursor;
    }
    floatingPosition(client = this.lastClient) {
      const rect = this.container.getBoundingClientRect();
      const p = client || { x: rect.left + 24, y: rect.top + 64 };
      const bounds = this.floating.getBoundingClientRect();
      const left = Math.max(8, Math.min(innerWidth - bounds.width - 8, Math.max(rect.left + 8, p.x + 12)));
      const top = Math.max(8, Math.min(innerHeight - bounds.height - 8, p.y - bounds.height - 14));
      this.floating.style.left = left + 'px'; this.floating.style.top = top + 'px';
    }
    showFloating(client) {
      if (!this.active() || this.hidden || document.querySelector('dialog[open]')) return;
      if (!this.selectedObject() && this.mode === 'select') { this.floating.hidden = true; return; }
      if (client) this.lastClient = client;
      this.floating.hidden = false; this.syncFloating(); this.floatingPosition();
    }
    syncFloating() {
      const obj = this.selectedObject(), drawing = obj || { type: this.mode, color: this.color, width: this.width, dashed: this.dashed };
      const tool = tools.find(t => t[0] === drawing.type);
      this.floatTitle.textContent = tool ? tool[this.en() ? 3 : 2] : '';
      this.floating.setAttribute('aria-label', this.text('画线快捷工具', 'Drawing quick tools'));
      this.colorInput.set(drawing.color); this.widthInput.value = drawing.width;
      this.colorInput.button.disabled = this.widthInput.disabled = this.dashButton.disabled = !!obj && !this.canEdit(obj);
      this.colorInput.button.setAttribute('aria-label', this.text('画线颜色', 'Drawing color')); this.widthInput.setAttribute('aria-label', this.text('画线粗细', 'Line width'));
      this.dashButton.title = this.text('虚线', 'Dashed line'); this.dashButton.setAttribute('aria-label', this.dashButton.title); this.dashButton.setAttribute('aria-pressed', String(drawing.dashed));
      const labels = { settings: ['画线设置', 'Drawing settings'], copy: ['复制图形 (Ctrl/⌘ D)', 'Duplicate drawing (Ctrl/⌘ D)'], lock: [obj?.locked ? '解锁此图形' : '锁定此图形', obj?.locked ? 'Unlock drawing' : 'Lock drawing'], delete: ['删除此图形 (Delete)', 'Delete drawing (Delete)'] };
      for (const [key, button] of Object.entries(this.floatButtons)) {
        button.hidden = !obj; button.title = labels[key][this.en() ? 1 : 0]; button.setAttribute('aria-label', button.title);
        button.disabled = key === 'lock' ? this.locked : !this.canEdit(obj);
      }
      this.floatButtons.lock.setAttribute('aria-pressed', String(!!obj?.locked)); setIcon(this.floatButtons.lock, obj?.locked ? 'unlock' : 'lock');
    }
    translate() {
      for (const [type, , zh, en, count] of tools) {
        const b = this.buttons.get(type); b.title = this.en() ? en : zh; b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', String(this.mode === type)); b.classList.toggle('active', this.mode === type);
        if(this.toolLabels.has(type)){this.toolLabels.get(type).textContent=this.en()?en:zh;b.setAttribute('aria-checked',String(this.mode===type));}
        if (this.mode === type) this.status.textContent = this.locked ? this.text('画线已锁定', 'Drawings locked') : this.hidden ? this.text('画线已隐藏', 'Drawings hidden') : type === 'select' ? this.text('悬停选择 · 拖动移动 · 双击设置 · 右键快捷工具', 'Hover to select · drag to move · double-click settings · right-click quick tools') : type === 'brush' ? this.text('按住并拖动画笔；Esc 取消', 'Drag to draw; Esc cancels') : type === 'path' ? this.text('连续点击添加拐点；Enter、双击或完成按钮结束；Esc 取消', 'Click to add vertices; Enter, double-click or Finish ends the path; Esc cancels') : isPosition(type) ? this.text('点击入场，再点击目标与边界；初始盈亏比 1:1，完成后拖动锚点调整', 'Click entry, then target and end; starts at 1:1, drag anchors to adjust') : (this.en() ? en : zh) + ' · ' + this.text(`依次点击 ${count} 个点；Esc 取消`, `Click ${count} point${count > 1 ? 's' : ''}; Esc cancels`);
      }
      if (this.finishPathButton) { this.finishPathButton.hidden = this.mode !== 'path' || !this.draft; this.finishPathButton.disabled = (this.draft?.points.length || 0) < 2; this.finishPathButton.textContent = this.text('完成路径', 'Finish path'); }
      for(const group of this.groupButtons.values()){
        const selected=tools.find(t=>t[0]===group.selected),name=selected[this.en()?3:2],label=this.text(group.zh,group.en);
        setIcon(group.main,group.selected);group.main.title=name+' · '+label;group.main.setAttribute('aria-label',group.main.title);
        group.main.setAttribute('aria-pressed',String(group.sections.some(s=>s.types.includes(this.mode))));group.main.classList.toggle('active',group.sections.some(s=>s.types.includes(this.mode)));
        group.toggle.title=this.text('展开','More')+' · '+label;group.toggle.setAttribute('aria-label',group.toggle.title);
      }
      if(this.openGroup){const id=this.openGroup;this.closeToolMenu();this.openToolMenu(id);}
      const labels = { undo: ['撤销 (Ctrl/⌘ Z)', 'Undo (Ctrl/⌘ Z)'], redo: ['重做 (Ctrl/⌘ Shift Z)', 'Redo (Ctrl/⌘ Shift Z)'], clear: ['清空当前标的画线', 'Clear drawings for this symbol'], hide: [this.hidden ? '显示画线' : '隐藏画线', this.hidden ? 'Show drawings' : 'Hide drawings'], lock: [this.locked ? '解锁全部画线' : '锁定全部画线', this.locked ? 'Unlock all drawings' : 'Lock all drawings'], magnet: ['磁吸 OHLC（Shift 临时启用）', 'Snap to OHLC (hold Shift temporarily)'], keep: ['连续绘图', 'Keep drawing'] };
      for (const [k, b] of Object.entries(this.actionButtons)) { b.title = labels[k][this.en() ? 1 : 0]; b.setAttribute('aria-label', b.title); }
      for (const [key, value] of [['hide', this.hidden], ['lock', this.locked], ['magnet', this.magnet], ['keep', this.keepDrawing]]) this.actionButtons[key].setAttribute('aria-pressed', String(!!value));
      setIcon(this.actionButtons.hide,this.hidden?'eyeOff':'eye');setIcon(this.actionButtons.lock,this.locked?'lock':'unlock');
      this.clearLabel.textContent = this.text('全删画线', 'Clear drawings');
      this.contextMenu.children[0].textContent = this.text('重置视图', 'Reset view'); this.contextMenu.children[1].textContent = this.text('清空当前标的画线', 'Clear drawings for this symbol'); this.contextMenu.children[2].textContent = this.text('更多设置…', 'Settings…');
      this.actionButtons.undo.disabled = !this.undoStack.length || this.locked; this.actionButtons.redo.disabled = !this.redoStack.length || this.locked; this.actionButtons.clear.disabled = !this.objects.length || this.locked;
      if (!this.saveFailed) this.storageStatus.textContent = this.text(`${this.objects.length} 个图形 · 自动保存在本机`, `${this.objects.length} drawings · saved on this computer`);
      this.syncFloating();
    }
    setMode(mode) {
      this.cancel(); this.mode = mode; if (mode !== 'select') { this.hidden = false; this.locked = false; }
      for(const group of this.groupButtons.values())if(group.sections.some(s=>s.types.includes(mode)))group.selected=mode;
      this.focused = true; this.translate(); this.cursor(mode === 'select' ? '' : 'crosshair');
      if (mode !== 'select') { const r = this.container.getBoundingClientRect(); this.showFloating({ x: r.left + 14, y: Math.max(80, r.top + 64) }); }
    }
    cancel() {
      this.colorInput?.close();
      this.closeToolMenu();
      if (this.drag?.before) this.objects = this.drag.before;
      this.drag = null; this.draft = null; this.selected = null; this.brushing = false; this.mode = 'select'; this.hovered = null;
      this.floating.hidden = true; this.contextMenu.hidden = true; this.cursor(); this.translate(); this.repaint();
    }
    setContext(key, bars, step, axisBars = bars) {
      this.bars = bars; this.axisBars = axisBars; this.step = step;
      if (this.key !== key) {
        this.cancel(); this.key = key; this.objects = []; this.selected = null; this.undoStack = []; this.redoStack = [];
        this.objects = this.stored();
      }
      this.translate(); this.repaint();
    }
    stored() { try { return validObjects(JSON.parse(this.storage.getItem('3xorange-drawings-v1:' + this.key) || '[]')); } catch { return []; } }
    save() {
      if (!this.key) return;
      try { this.storage.setItem('3xorange-drawings-v1:' + this.key, JSON.stringify(this.objects)); this.saveFailed = false; }
      catch { this.saveFailed = true; this.storageStatus.textContent = this.text('存储不可用；画线仅在本次页面保留', 'Storage unavailable; drawings last for this page only'); }
      // Other charts showing the same symbol pick up the change.
      window.dispatchEvent(new CustomEvent('studio:drawings', { detail: { key: this.key, from: this } }));
      this.translate();
    }
    checkpoint(before = this.objects) { this.undoStack.push(clone(before)); if (this.undoStack.length > 40) this.undoStack.shift(); this.redoStack = []; }
    newDrawing(type) {
      return {id:global.crypto?.randomUUID?.()||'drawing-'+Date.now()+'-'+Math.random().toString(36).slice(2),
        type,points:[],color:this.color,width:this.width,dashed:this.dashed,text:'',fillOpacity:.12};
    }
    addPriceLine(point) {
      if(!this.active()||this.locked||this.hidden||!finitePoint(point)||this.objects.length>=200)return;
      this.cancel();this.draft=this.newDrawing('horizontal');this.draft.points.push(point);this.finish();
    }
    history(direction) {
      if (this.locked) return;
      this.cancel(); const from = direction < 0 ? this.undoStack : this.redoStack, to = direction < 0 ? this.redoStack : this.undoStack;
      if (!from.length) return; to.push(clone(this.objects)); this.objects = from.pop(); this.selected = null; this.save(); this.repaint();
    }
    removeSelected() { if (!this.canEdit()) return; this.checkpoint(); this.objects = this.objects.filter(o => o.id !== this.selected); this.selected = null; this.floating.hidden = true; this.save(); this.repaint(); }
    changeStyle(patch) {
      const obj = this.selectedObject();
      if (obj && this.canEdit(obj)) { this.checkpoint(); Object.assign(obj, patch); this.save(); this.repaint(); }
      this.syncFloating();
    }
    duplicateSelected() {
      const obj = this.selectedObject(); if (!this.canEdit(obj) || this.objects.length >= 200) return;
      this.checkpoint(); const copy = clone(obj); copy.id = global.crypto?.randomUUID?.() || `drawing-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      copy.points = obj.points.map(p => { const q = this.screen(p); return this.point(q.x + 18, q.y + 18) || p; });
      this.objects.push(copy); this.selected = copy.id; this.save(); this.repaint(); this.showFloating();
    }
    toggleObjectLock() {
      const obj = this.selectedObject(); if (!obj || this.locked) return;
      this.checkpoint(); obj.locked = !obj.locked; this.save(); this.repaint(); this.syncFloating();
    }
    confirmClear() {
      if (!this.objects.length || this.locked) return;
      this.dialog(this.text('清空画线', 'Clear drawings'), this.text('清空当前标的的全部画线？清空后仍可撤销。', 'Clear every drawing for this symbol? You can undo this.'), null, () => { this.checkpoint(); this.objects = []; this.selected = null; this.save(); this.repaint(); });
    }
    editText(obj, isNew = false) {
      this.dialog(this.text('文字标注', 'Text annotation'), this.text('最多 240 个字符，支持换行。', 'Up to 240 characters; multiple lines supported.'), obj.text || '', value => {
        const text = value.trim(); if (!text) return;
        this.checkpoint(); if (isNew) this.objects.push(obj); obj.text = text; this.selected = obj.id; this.save(); this.repaint();
      });
    }
    dialog(title, note, value, apply) {
      this.floating.hidden = true;
      const dialog = el('dialog', 'chart-dialog drawing-dialog'), form = el('form'); form.method = 'dialog';
      const head = el('div', 'chart-dialog-head'); head.append(el('h2', '', title));
      const close = el('button', 'chart-icon', '×'); close.type = 'button'; close.setAttribute('aria-label', this.text('关闭', 'Close')); close.onclick = () => dialog.close(); head.append(close);
      form.append(head, el('p', 'chart-dialog-note', note)); let input;
      if (value !== null) { input = el('textarea'); input.maxLength = 240; input.rows = 4; input.value = value; input.setAttribute('aria-label', title); form.append(input); }
      const foot = el('div', 'chart-dialog-foot'), cancel = el('button', 'chart-action', this.text('取消', 'Cancel')), save = el('button', 'chart-primary', this.text('确定', 'Apply'));
      cancel.type = 'button'; cancel.onclick = () => dialog.close(); save.type = 'submit'; foot.append(cancel, save); form.append(foot);
      form.onsubmit = e => { e.preventDefault(); apply(input?.value); dialog.close(); };
      dialog.append(form); this.root.append(dialog); dialog.addEventListener('close', () => { dialog.remove(); this.showFloating(); }); dialog.showModal(); if (input) input.focus();
    }
    openSettings() {
      const obj = this.selectedObject(); if (!this.canEdit(obj)) return;
      this.floating.hidden = true; const dialog = el('dialog', 'chart-dialog drawing-dialog'), form = el('form'); form.method = 'dialog';
      const tool = tools.find(t => t[0] === obj.type); const head = el('div', 'chart-dialog-head'); head.append(el('h2', '', (tool?.[this.en() ? 3 : 2] || '') + this.text('设置', ' settings')));
      const close = el('button', 'chart-icon', '×'); close.type = 'button'; close.setAttribute('aria-label', this.text('关闭', 'Close')); close.onclick = () => dialog.close(); head.append(close); form.append(head);
      const fields = el('div', 'drawing-settings-fields');
      const colorLabel = el('div', 'chart-setting-field', this.text('颜色', 'Color'));
      const color = global.OrangeChartControls.color(obj.color,this.text('图形颜色','Object color'),value=>this.changeStyle({color:value}));
      colorLabel.append(color.field);
      const widthLabel = el('label', 'chart-setting-field', this.text('线宽', 'Width')), width = el('select'); for (const n of [1, 2, 3, 4]) { const opt = el('option', '', n + 'px'); opt.value = n; width.append(opt); } width.value = obj.width; width.setAttribute('aria-label', this.text('图形线宽', 'Object width')); widthLabel.append(width);
      const dashLabel = el('label', 'chart-setting-field', this.text('虚线', 'Dashed')), dash = el('input'); dash.type = 'checkbox'; dash.checked = obj.dashed; dashLabel.append(dash); fields.append(colorLabel, widthLabel, dashLabel);
      let fill, text, levels;
      if (['rectangle', 'ellipse', 'triangle', 'channel', 'measure'].includes(obj.type) || isPosition(obj.type)) { const label = el('label', 'chart-setting-field', this.text('填充不透明度 %', 'Fill opacity %')); fill = el('input'); fill.type = 'number'; fill.min = 0; fill.max = 80; fill.value = Math.round((obj.fillOpacity ?? .12) * 100); label.append(fill); fields.append(label); }
      if (obj.type === 'text') { const label = el('label', 'drawing-settings-text', this.text('文字内容', 'Text')); text = el('textarea'); text.rows = 3; text.maxLength = 240; text.value = obj.text; text.setAttribute('aria-label', this.text('文字内容', 'Text content')); label.append(text); fields.append(label); }
      if (['fib', 'fibext'].includes(obj.type)) { const label = el('label', 'drawing-settings-text', this.text('比例（逗号分隔）', 'Levels (comma separated)')); levels = el('input'); levels.value = this.fibLevels(obj).map(x => x.ratio).join(', '); levels.setAttribute('aria-label', this.text('斐波那契比例', 'Fibonacci levels')); label.append(levels); fields.append(label); }
      const coordinates = [];
      if (!['brush','path'].includes(obj.type)) {
        fields.append(el('h3', 'chart-settings-subtitle', this.text('坐标', 'Coordinates')));
        obj.points.forEach((point, index) => {
          const row = el('div', 'drawing-coordinate-row'), time = el('input'), price = el('input'); time.type = 'datetime-local'; time.step = '1';
          const local = new Date(point.time * 1000 - new Date(point.time * 1000).getTimezoneOffset() * 60000).toISOString().slice(0, 19); time.value = local;
          const position = isPosition(obj.type), name = position ? this.text(['入场','目标','止损'][index], ['Entry','Target','Stop'][index]) : '#' + (index + 1);
          time.setAttribute('aria-label', position ? this.text(index === 0 ? '开始时间' : '结束时间', index === 0 ? 'Start time' : 'End time') : this.text(`锚点 ${index + 1} 时间`, `Anchor ${index + 1} time`));
          price.type = 'number'; price.step = 'any'; price.value = point.price; price.required = true; price.setAttribute('aria-label', position ? name + this.text('价格',' price') : this.text(`锚点 ${index + 1} 价格`, `Anchor ${index + 1} price`));
          if (position) { row.classList.add('drawing-position-coordinate'); if(index === 2){ time.hidden = true; time.disabled = true; } }
          row.append(el('span', '', name), time, price); fields.append(row); coordinates.push({ time, price, local, point });
        });
      }
      const error = el('p', 'chart-form-error'); error.setAttribute('role', 'alert'); const foot = el('div', 'chart-dialog-foot'), cancel = el('button', 'chart-action', this.text('取消', 'Cancel')), apply = el('button', 'chart-primary', this.text('确定', 'Apply')); cancel.type = 'button'; cancel.onclick = () => dialog.close(); apply.type = 'submit'; foot.append(cancel, apply);
      form.append(fields, error, foot); dialog.append(form); this.root.append(dialog); dialog.addEventListener('close', () => { dialog.remove(); this.showFloating(); });
      form.onsubmit = e => {
        e.preventDefault();
        const next = coordinates.map(({ time, price, local, point }) => ({ time: time.value === local ? point.time : new Date(time.value).getTime() / 1000, price: +price.value }));
        if (isPosition(obj.type)) {
          next[2].time = next[1].time;
          if (!positionMetrics({ ...obj, points: next })) { error.textContent = this.text('多头须满足：目标价 > 入场价 > 止损价；空头相反。开始和结束时间须不同。', 'Long: target > entry > stop; short: target < entry < stop. Start and end times must differ.'); return; }
        }
        const ratios = levels ? levels.value.split(/[,，\s]+/).filter(Boolean).map(Number) : null;
        if (next.some(p => !finitePoint(p)) || ratios && (!ratios.length || ratios.length > 20 || ratios.some(x => !Number.isFinite(x) || Math.abs(x) > 10))) { error.textContent = this.text('请检查坐标和比例；比例最多 20 个，范围 −10 至 10。', 'Check coordinates and levels; up to 20 levels between −10 and 10.'); return; }
        this.checkpoint(); Object.assign(obj, { color: color.value, width: +width.value, dashed: dash.checked });
        if (coordinates.length) obj.points = next; if (fill) obj.fillOpacity = +fill.value / 100; if (text) obj.text = text.value.slice(0, 240); if (ratios) obj.levels = [...new Set(ratios)];
        this.save(); this.repaint(); dialog.close();
      }; dialog.showModal();
    }
    dimensions() { return { width: this.chart.timeScale().width(), height: this.chart.panes()[0]?.getHeight() || 0 }; }
    screen(p) { const index = timeIndex(this.axisBars, p.time, this.step); return { x: index === null ? null : logicalCoordinate(this.chart.timeScale(), index), y: this.series.priceToCoordinate(p.price) }; }
    point(x, y, snap = false) {
      const index = coordinateLogical(this.chart.timeScale(), x), price = this.series.coordinateToPrice(y), time = indexTime(this.axisBars, index, this.step);
      if (time === null || !Number.isFinite(price)) return null;
      const bar = this.bars[Math.round(index)];
      if (snap && bar) {
        const nearest = [bar.open, bar.high, bar.low, bar.close].sort((a, b) => Math.abs(this.series.priceToCoordinate(a) - y) - Math.abs(this.series.priceToCoordinate(b) - y))[0];
        return { time: bar.utcTime ?? bar.time, price: nearest };
      }
      return { time, price };
    }
    position(event) {
      const e = event.touches?.[0] || event.changedTouches?.[0] || event, rect = this.container.getBoundingClientRect();
      const leftAxis=this.chart.priceScale?.('left',0)?.width?.()||0;
      const x = e.clientX - rect.left - leftAxis, y = e.clientY - rect.top, { width, height } = this.dimensions();
      return x >= 0 && x <= width && y >= 0 && y <= height ? { x, y } : null;
    }
    anchorPoint(pos, shift, squareAnchor) {
      if(shift&&squareAnchor) {
        const start=this.screen(squareAnchor);
        const bounds=this.dimensions();
        if(Number.isFinite(start.x)&&Number.isFinite(start.y)&&start.x>=0&&start.x<=bounds.width&&start.y>=0&&start.y<=bounds.height)pos=squareCorner(start,pos,bounds);
        return this.point(pos.x,pos.y);
      }
      return this.point(pos.x,pos.y,shift||this.magnet);
    }
    resizeCursor(obj, handle) {
      if(obj.type!=='rectangle')return 'nwse-resize';
      const corners=rectangleCorners(obj.points.map(p=>this.screen(p)));
      const p=corners[handle], opposite=corners[(handle+2)%4];
      return (p.x-opposite.x)*(p.y-opposite.y)>=0?'nwse-resize':'nesw-resize';
    }
    hit(p) {
      if (this.hidden) return null;
      for (const obj of drawingOrder(this.objects, this.selected).reverse()) {
        const pts = obj.points.map(x => this.screen(x)); if (pts.some(q => q.x === null || q.y === null)) continue;
        const handles=obj.type==='rectangle'?rectangleCorners(pts):pts;
        if (obj.type!=='brush'&&this.showsHandles(obj)) {
          let handle=-1,best=10;
          for(const [index,q] of handles.entries()){
            const gap=Math.hypot(q.x-p.x,q.y-p.y);
            if(gap<best){best=gap;handle=index;}
          }
          if(handle>=0)return {obj,handle};
        }
        const [a, b] = pts;
        let near = false;
        if (obj.type === 'horizontal') near = Math.abs(p.y - a.y) < 7;
        else if (obj.type === 'horizontalRay') near = p.x >= a.x - 7 && Math.abs(p.y - a.y) < 7;
        else if (obj.type === 'vertical') near = Math.abs(p.x - a.x) < 7;
        else if (obj.type === 'text') { const lines = obj.text.split('\n'), w = Math.max(...lines.map(x => x.length)) * 9; near = p.x >= a.x - 5 && p.x <= a.x + Math.min(420, w) + 10 && p.y >= a.y - 20 && p.y <= a.y + lines.length * 19; }
        else if (['rectangle', 'measure'].includes(obj.type)) { const corners = rectangleCorners(pts); near = corners.some((q, i) => distance(p, q, corners[(i + 1) % 4]) < 7); }
        else if (obj.type === 'ellipse') {
          const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(a.x - b.x) / 2, ry = Math.abs(a.y - b.y) / 2;
          // Test the outline, not the filled interior, including very flat ellipses.
          if (rx === 0 || ry === 0) near = distance(p, { x: cx - rx, y: cy - ry }, { x: cx + rx, y: cy + ry }) < 7;
          else {
            let previous = { x: cx + rx, y: cy };
            for (let i = 1; i <= 96 && !near; i++) {
              const angle = i * Math.PI * 2 / 96, next = { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
              near = distance(p, previous, next) < 7; previous = next;
            }
          }
        }
        else if (['fib', 'fibext'].includes(obj.type)) {
          const left = Math.min(...pts.map(q => q.x)), right = Math.max(...pts.map(q => q.x), left + 80);
          near = this.fibLevels(obj).some(l => Math.abs(p.y - this.series.priceToCoordinate(l.price)) < 7 && p.x >= left - 7 && p.x <= right + 7)
            || pts.some((q, i) => i > 0 && distance(p, pts[i - 1], q) < 7);
        }
        else if (obj.type === 'channel') { const c = pts[2], dy = c.y - (Math.abs(b.x - a.x) > 0.1 ? a.y + (c.x - a.x) * (b.y - a.y) / (b.x - a.x) : a.y); near = distance(p, a, b) < 7 || distance(p, { x: a.x, y: a.y + dy }, { x: b.x, y: b.y + dy }) < 7; }
        else if (obj.type === 'triangle') near = pts.some((q, i) => distance(p, q, pts[(i + 1) % 3]) < 7);
        else if (isPosition(obj.type)) {
          const c = pts[2], left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
          near = [a.y,b.y,c.y].some(y => distance(p,{x:left,y},{x:right,y}) < 7)
            || [left,right].some(x => distance(p,{x,y:b.y},{x,y:c.y}) < 7);
        }
        else if (['brush','path'].includes(obj.type)) near = pts.some((q, i) => i && distance(p, pts[i - 1], q) < 7);
        else near = distance(p, a, b, obj.type === 'extended' ? -Infinity : 0, ['extended', 'ray'].includes(obj.type) ? Infinity : 1) < 7;
        if (near) return { obj, handle: -1 };
      }
      return null;
    }
    bind() {
      const { signal } = this.scope;
      const stop = e => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
      const client = e => { const p = e.touches?.[0] || e.changedTouches?.[0] || e; return { x: p.clientX, y: p.clientY }; };
      const control = e => e.target.closest('button,input,select,textarea,[data-indicator-header],.indicator-pane-header');
      const down = e => {
        if (!this.active() || control(e) || e.button > 0 || (e.touches && e.touches.length !== 1)) return;
        this.focused = true; const pos = this.position(e); if (!pos || !this.bars.length) return;
        this.contextMenu.hidden = true; this.lastClient = client(e);
        if (this.mode === 'select') {
          const hit = this.hit(pos); this.selectObject(hit?.obj);
          if (hit) {
            stop(e); this.showFloating(this.lastClient);
            if (this.canEdit(hit.obj)) this.drag = { id: hit.obj.id, handle: hit.handle, start: pos, before: clone(this.objects), points: clone(hit.obj.points), moved: false };
          } else { this.floating.hidden = true; this.cursor(); }
          return;
        }
        if (this.locked || this.hidden) return; stop(e);
        if (this.mode === 'path' && e.detail > 1) return;
        const squareAnchor=this.mode==='rectangle'&&this.draft?.points[0];
        const point=this.anchorPoint(pos,e.shiftKey,squareAnchor);if(!point)return;
        if (this.objects.length >= 200 && !this.draft) { this.status.textContent = this.text('每个标的最多保存 200 个图形，请先删除部分画线。', 'Up to 200 drawings per symbol. Remove some drawings first.'); return; }
        this.floating.hidden = true;
        if (!this.draft) this.draft = this.newDrawing(this.mode);
        const last = this.draft.points.at(-1);
        if (this.mode !== 'path' || !last || Math.hypot(this.screen(last).x - pos.x, this.screen(last).y - pos.y) >= 3) this.draft.points.push(point);
        this.preview = point;
        if (this.mode === 'brush') this.brushing = true;
        else if (this.mode === 'path') { if(this.draft.points.length >= 1000)this.finishPath(); else this.translate(); }
        else if (this.draft.points.length >= tools.find(t => t[0] === this.mode)[4]) this.finish();
        this.repaint();
      };
      const move = e => {
        if (!this.active()) return;
        if (control(e)) { this.cursor(); return; }
        const pos = this.position(e); if (!pos) { if (!this.drag) this.cursor(); return; }
        if (this.drag) {
          stop(e); const obj = this.selectedObject(); if (!obj) return;
          if (Math.hypot(pos.x - this.drag.start.x, pos.y - this.drag.start.y) < 3 && !this.drag.moved) return;
          const {handle,points:original}=this.drag;
          this.drag.moved = true; this.floating.hidden = true; this.cursor(handle >= 0 ? this.resizeCursor(obj,handle) : 'grabbing');
          if (handle >= 0) {
            let opposite;
            if(obj.type==='rectangle'){
              const [x,y]=rectangleCornerIndices[(handle+2)%4];
              opposite={time:original[x].time,price:original[y].price};
            }
            const p=this.anchorPoint(pos,e.shiftKey,opposite);
            if(p){
              if(obj.type==='rectangle')obj.points=resizeRectangle(original,handle,p);
              else if(isPosition(obj.type)){const points=positionAnchor(obj,handle,p);if(points)obj.points=points;}
              else obj.points[handle]=p;
            }
          }
          else { const dx = pos.x - this.drag.start.x, dy = pos.y - this.drag.start.y; obj.points = this.drag.points.map(p => { const q = this.screen(p); return this.point(q.x + dx, q.y + dy) || p; }); }
          this.repaint(); return;
        }
        if (this.draft) {
          const p=this.anchorPoint(pos,e.shiftKey,this.mode==='rectangle'&&this.draft.points[0]);if(!p)return;this.preview=p;
          if (this.brushing) { stop(e); const last = this.screen(this.draft.points.at(-1)); if (Math.hypot(last.x - pos.x, last.y - pos.y) > 3 && this.draft.points.length < 1000) this.draft.points.push(p); }
          this.repaint();
        } else if (this.mode === 'select') {
          const hit = this.hit(pos), hovered = hit?.obj.id || null;
          this.cursor(hit ? hit.handle >= 0 ? this.resizeCursor(hit.obj,hit.handle) : 'pointer' : '');
          if (this.hovered !== hovered) { this.hovered = hovered; this.repaint(); }
        } else this.cursor('crosshair');
      };
      const up = e => {
        if (this.drag) { stop(e); if (this.drag.moved) this.checkpoint(this.drag.before); this.drag = null; this.save(); this.repaint(); this.cursor('pointer'); this.showFloating(client(e)); }
        if (this.brushing) { stop(e); this.brushing = false; if (this.draft.points.length > 1) this.finish(); else this.cancel(); }
      };
      this.container.addEventListener('mousedown', down, true); this.container.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, { capture: true, signal });
      this.container.addEventListener('mouseleave', () => { if (!this.drag && !this.draft) { this.hovered = null; this.cursor(); this.repaint(); } });
      this.container.addEventListener('touchstart', down, { capture: true, passive: false }); this.container.addEventListener('touchmove', move, { capture: true, passive: false }); this.container.addEventListener('touchend', up, { capture: true, passive: false });
      this.container.addEventListener('touchcancel', () => this.cancel(), true);
      this.container.addEventListener('dblclick', e => { if (control(e) || !this.active()) return; if(this.draft?.type==='path'){stop(e);this.finishPath();return;} const pos = this.position(e), hit = pos && this.hit(pos); if (hit) { stop(e); this.selectObject(hit.obj); this.openSettings(); } }, true);
      this.container.addEventListener('contextmenu', e => {
        if (!this.active() || control(e)) return; const pos = this.position(e); if (!pos) return; stop(e);
        if (this.draft || this.mode !== 'select') { this.cancel(); return; }
        const hit = this.hit(pos);
        if (hit) { this.selectObject(hit.obj); this.showFloating(client(e)); }
        else { this.selected = null; this.floating.hidden = true; this.contextMenu.hidden = false; this.contextMenu.style.left = Math.max(8, Math.min(innerWidth - 210, e.clientX)) + 'px'; this.contextMenu.style.top = Math.max(8, Math.min(innerHeight - 135, e.clientY)) + 'px'; }
      }, true);
      this.container.addEventListener('wheel', () => { this.floating.hidden = true; this.contextMenu.hidden = true; }, { passive: true });
      this.root.addEventListener('scroll', () => { this.floating.hidden = true; this.contextMenu.hidden = true; }, { passive: true });
      window.addEventListener('blur', () => { if (this.drag || this.draft) this.cancel(); }, { signal });
      window.addEventListener('resize', () => { if (!this.floating.hidden) this.floatingPosition(); }, { signal });
      window.addEventListener('studio:drawings', e => {
        if (e.detail.from === this || e.detail.key !== this.key || this.drag) return;
        const before = validObjects(this.objects), after = this.stored();
        this.undoStack = this.undoStack.map(x => follow(x, before, after)); this.redoStack = this.redoStack.map(x => follow(x, before, after));
        this.objects = after;
        if (!this.selectedObject()) { this.selected = null; this.floating.hidden = true; }
        this.translate(); this.repaint();
      }, { signal });
      document.addEventListener('mousedown', e => { if (!this.root.contains(e.target)) { this.focused = false; this.floating.hidden = true; this.contextMenu.hidden = true; } }, { signal });
      document.addEventListener('keydown', e => {
        if (!this.focused || !this.active() || document.querySelector('dialog[open],.chart-popup:popover-open') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
        if (e.key === 'Escape') { this.cancel(); return; }
        if (e.key === 'Enter' && this.draft?.type === 'path') { e.preventDefault(); this.finishPath(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { if (this.selected) { e.preventDefault(); this.removeSelected(); } }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.history(e.shiftKey ? 1 : -1); }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); this.history(1); }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && this.selected) { e.preventDefault(); this.duplicateSelected(); }
      }, { signal });
    }
    destroy() {
      this.scope.abort(); this.closeToolMenu();
      for (const node of [this.toolMenu, this.floating, this.contextMenu]) node.remove();
      this.series.detachPrimitive(this.primitive);
    }
    finishPath() {
      if (this.draft?.type !== 'path' || this.draft.points.length < 2) return;
      this.finish();
    }
    finish() {
      const obj = this.draft; this.draft = null; this.mode = this.keepDrawing ? obj.type : 'select';
      if (isPosition(obj.type)) obj.points = initialPosition(obj.type, obj.points, this.step);
      if (obj.type === 'text') { this.mode = 'select'; this.editText(obj, true); this.translate(); return; }
      this.checkpoint(); this.objects.push(obj); this.selected = this.keepDrawing ? null : obj.id; this.save(); this.repaint();
      this.cursor(this.keepDrawing ? 'crosshair' : 'pointer'); if (!this.keepDrawing) this.showFloating(this.lastClient);
    }
    fibLevels(obj) {
      const [a, b, c] = obj.points;
      return (obj.levels?.length ? obj.levels : obj.type === 'fibext' ? [0, 0.618, 1, 1.618, 2.618] : [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]).map(r => ({ ratio: r, price: obj.type === 'fibext' ? c.price + (b.price - a.price) * r : b.price + (a.price - b.price) * r }));
    }
    draw(ctx, size) {
      if (this.hidden || !this.bars.length) return;
      const objects = drawingOrder(this.objects, this.selected);
      if (this.draft) {
        const obj = clone(this.draft);
        if (obj.type === 'path' && this.preview) obj.points.push(this.preview);
        else if (obj.type !== 'brush' && this.preview) while (obj.points.length < tools.find(t => t[0] === obj.type)[4]) obj.points.push(this.preview);
        if (isPosition(obj.type)) obj.points = initialPosition(obj.type, obj.points, this.step);
        objects.push(obj);
      }
      for (const obj of objects) {
        const pts = obj.points.map(p => this.screen(p)); if (!pts.length || pts.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
        ctx.save(); ctx.strokeStyle = obj.color; ctx.fillStyle = obj.color + Math.round((obj.fillOpacity ?? .12) * 255).toString(16).padStart(2, '0'); ctx.lineWidth = obj.width + (this.hovered === obj.id ? .5 : 0); ctx.setLineDash(obj.dashed ? [6, 4] : []); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        this.drawObject(ctx, obj, pts, size);
        if (this.showsHandles(obj) || obj === objects.at(-1) && this.draft) {
          ctx.setLineDash([]); ctx.lineWidth = 1.5;
          const handles=obj.type==='rectangle'?rectangleCorners(pts):obj.type==='brush'?[pts[0],pts.at(-1)]:pts;
          const surface=document.documentElement.classList.contains('light')?'#f7f6f2':'#171b1b';
          for(const p of handles){ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle=surface;ctx.fill();ctx.stroke();}
        }
        ctx.restore();
      }
    }
    drawObject(ctx, obj, pts, size) {
      const [a, b, c] = pts, line = (p, q) => { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
      const label = (text, x, y, color = obj.color) => {
        ctx.save(); ctx.setLineDash([]); ctx.font = '12px sans-serif'; ctx.textBaseline = 'middle';
        const width = Math.min(size.width - 8, ctx.measureText(text).width + 12); x = Math.max(4, Math.min(size.width - width - 4, x)); y = Math.max(12, Math.min(size.height - 12, y));
        ctx.fillStyle = document.documentElement.classList.contains('light') ? '#fbfaf7ec' : '#171b20ed'; ctx.fillRect(x, y - 10, width, 20); ctx.fillStyle = color; ctx.fillText(text, x + 6, y, width - 8); ctx.restore();
      };
      if (obj.type === 'horizontal') line({ x: 0, y: a.y }, { x: size.width, y: a.y });
      else if (obj.type === 'horizontalRay') { if (a.x <= size.width) line({ x: Math.max(0, a.x), y: a.y }, { x: size.width, y: a.y }); }
      else if (obj.type === 'vertical') line({ x: a.x, y: 0 }, { x: a.x, y: size.height });
      else if (obj.type === 'text') {
        ctx.font = '14px sans-serif'; ctx.textBaseline = 'top'; ctx.fillStyle = obj.color;
        obj.text.split('\n').forEach((text, i) => ctx.fillText(text, a.x + 4, a.y + i * 19, 420));
      } else if (['fib', 'fibext'].includes(obj.type)) {
        ctx.save(); ctx.setLineDash([3, 4]); for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i]); ctx.restore();
        const left = Math.min(...pts.map(p => p.x)), right = Math.max(...pts.map(p => p.x));
        for (const level of this.fibLevels(obj)) {
          const y = this.series.priceToCoordinate(level.price); if (!Number.isFinite(y) || y < -20 || y > size.height + 20) continue;
          ctx.globalAlpha = level.ratio === 0.618 ? 1 : 0.7; line({ x: left, y }, { x: Math.max(right, left + 80), y });
          label(`${level.ratio}  (${this.format(level.price)})`, left + 2, y - 11);
        }
      } else if (isPosition(obj.type)) {
        const metrics = positionMetrics(obj); if (!metrics) return;
        const left = Math.min(a.x,b.x), right = Math.max(a.x,b.x), width = right-left;
        const alpha = Math.round((obj.fillOpacity ?? .12)*255).toString(16).padStart(2,'0');
        for (const [point,color] of [[b,'#2ebd85'],[c,'#f6465d']]) {
          ctx.fillStyle = color+alpha; ctx.strokeStyle = color;
          ctx.fillRect(left,Math.min(a.y,point.y),width,Math.abs(a.y-point.y));
          ctx.strokeRect(left,Math.min(a.y,point.y),width,Math.abs(a.y-point.y));
        }
        ctx.strokeStyle = obj.color; line({x:left,y:a.y},{x:right,y:a.y});
        const percent = amount => metrics.entry ? ` (${(amount/Math.abs(metrics.entry)*100).toFixed(2)}%)` : '';
        label(`${this.text('目标','Target')} ${this.format(metrics.target)} · +${this.format(metrics.reward)}${percent(metrics.reward)}`,left, b.y + (b.y < a.y ? -14 : 14), '#2ebd85');
        label(`${this.text(obj.type==='longPosition'?'多头':'空头',obj.type==='longPosition'?'Long':'Short')} · ${this.text('入场','Entry')} ${this.format(metrics.entry)} · ${this.text('盈亏比','R/R')} ${metrics.ratio.toFixed(2)}`,left,a.y-13);
        label(`${this.text('止损','Stop')} ${this.format(metrics.stop)} · −${this.format(metrics.risk)}${percent(metrics.risk)}`,left,c.y + (c.y > a.y ? 14 : -14),'#f6465d');
      } else if (obj.type === 'rectangle' || obj.type === 'measure') {
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
        if (obj.type === 'measure') { const positive = obj.points[1].price >= obj.points[0].price; ctx.strokeStyle = positive ? '#2ebd85' : '#f6465d'; ctx.fillStyle = ctx.strokeStyle + Math.round((obj.fillOpacity ?? .12)*255).toString(16).padStart(2,'0'); }
        ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
        if (obj.type === 'measure') {
          const {change:diff,percent:pct,bars:count,seconds} = rangeMetrics(obj.points,this.axisBars,this.step);
          const elapsed = seconds >= 86400 ? (seconds / 86400).toFixed(1) + 'd' : seconds >= 3600 ? (seconds / 3600).toFixed(1) + 'h' : (seconds / 60).toFixed(0) + 'm';
          const signed = diff >= 0 ? '+' : ''; label(`${signed}${this.format(diff)} (${pct === null ? '—' : (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%'})`, x, y - 15, ctx.strokeStyle);
          label(`${count} ${this.text('根 K 线', 'bars')} · ${elapsed}`, x, y + 10, ctx.strokeStyle);
        }
      } else if (obj.type === 'ellipse') { ctx.beginPath(); ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.max(0.1, Math.abs(b.x - a.x) / 2), Math.max(0.1, Math.abs(b.y - a.y) / 2), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      else if (obj.type === 'triangle') { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (obj.type === 'channel') {
        const dy = c.y - (Math.abs(b.x - a.x) > 0.1 ? a.y + (c.x - a.x) * (b.y - a.y) / (b.x - a.x) : a.y); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x, b.y + dy); ctx.lineTo(a.x, a.y + dy); ctx.closePath(); ctx.fill();
        line(a, b); line({ x: a.x, y: a.y + dy }, { x: b.x, y: b.y + dy }); ctx.setLineDash([4, 4]); line({ x: a.x, y: a.y + dy / 2 }, { x: b.x, y: b.y + dy / 2 });
      } else if (['brush','path'].includes(obj.type)) {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke();
        if(obj.type==='path' && pts.length>1){
          const end=pts.at(-1),previous=[...pts].reverse().find(p=>Math.hypot(p.x-end.x,p.y-end.y)>1);
          if(previous){const angle=Math.atan2(end.y-previous.y,end.x-previous.x),len=10+obj.width;
            line(end,{x:end.x-len*Math.cos(angle-.45),y:end.y-len*Math.sin(angle-.45)});line(end,{x:end.x-len*Math.cos(angle+.45),y:end.y-len*Math.sin(angle+.45)});}
        }
      }
      else {
        let p = a, q = b;
        if (['ray', 'extended'].includes(obj.type)) {
          const dx = b.x - a.x, dy = b.y - a.y;
          if (Math.abs(dx) > 0.1) { const end = dx > 0 ? size.width : 0; q = { x: end, y: a.y + (end - a.x) * dy / dx }; if (obj.type === 'extended') { const start = dx > 0 ? 0 : size.width; p = { x: start, y: a.y + (start - a.x) * dy / dx }; } }
          else { q = { x: a.x, y: dy > 0 ? size.height : 0 }; if (obj.type === 'extended') p = { x: a.x, y: dy > 0 ? 0 : size.height }; }
        }
        line(p, q);
        if (obj.type === 'arrow') { const angle = Math.atan2(b.y - a.y, b.x - a.x), len = 10 + obj.width; line(b, { x: b.x - len * Math.cos(angle - 0.45), y: b.y - len * Math.sin(angle - 0.45) }); line(b, { x: b.x - len * Math.cos(angle + 0.45), y: b.y - len * Math.sin(angle + 0.45) }); }
      }
    }
    format(n) { return n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) >= 10 ? 2 : Math.abs(n) >= 1 ? 4 : 6 }); }
  };
})(typeof window === 'undefined' ? globalThis : window);

