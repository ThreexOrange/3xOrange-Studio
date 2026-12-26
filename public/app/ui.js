// DOM helpers and the few shared controls. No framework: modules may use these or plain DOM.
const SVG = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'textContent', 'innerHTML', 'selected', 'title', 'tabIndex', 'htmlFor', 'placeholder', 'min', 'max', 'step', 'open', 'draggable', 'href', 'src', 'alt', 'className', 'rows', 'maxLength', 'name']);

function fill(node, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style') { if (typeof v === 'string') node.style.cssText = v; else for (const [p, x] of Object.entries(v)) if (x !== null && x !== undefined) node.style.setProperty(p.startsWith('--') ? p : p.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), x); }
    else if (k === 'data') Object.assign(node.dataset, v);
    else if (PROPS.has(k) && !(node instanceof SVGElement)) node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(9)) if (kid !== null && kid !== undefined && kid !== false) node.append(kid instanceof Node ? kid : String(kid));
  return node;
}
const plain = x => x && typeof x === 'object' && !(x instanceof Node) && !Array.isArray(x);

// h('button.cta#go', { onclick }, 'text', child)
export function h(spec, ...rest) {
  const props = plain(rest[0]) ? rest.shift() : null, [, tag, more] = spec.match(/^([a-z0-9]*)(.*)$/i), node = document.createElement(tag || 'div');
  for (const part of more.match(/[.#][^.#]+/g) || []) if (part[0] === '.') node.classList.add(part.slice(1)); else node.id = part.slice(1);
  return fill(node, props, rest);
}
export function s(tag, ...rest) { const props = plain(rest[0]) ? rest.shift() : null; return fill(document.createElementNS(SVG, tag), props, rest); }

const ICONS = {
  grip: '<circle cx="9" cy="7" r="1.3"/><circle cx="15" cy="7" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="17" r="1.3"/><circle cx="15" cy="17" r="1.3"/>',
  minus: '<path d="M5 12h14"/>', max: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>', min: '<path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', down: '<path d="m7 10 5 5 5-5"/>', back: '<path d="M11 6 5 12l6 6M5 12h14"/>', pin: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6ZM12 15v5"/>', eye: '<path d="M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="2.800"/>', hide: '<path d="M4 4l16 16M9.500 5.900A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-3 3.700M6 7.500A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-1"/>', replay: '<path d="M12 6 5.500 12l6.500 6ZM19.500 6 13 12l6.500 6Z"/>', cut: '<path d="M12 3v18"/><circle cx="6.500" cy="7" r="2.300"/><circle cx="6.500" cy="17" r="2.300"/><path d="m8.500 8.300 11 7.700M8.500 15.700 19.500 8"/>', jump: '<path d="M5 6v12l7-6ZM12 6v12l7-6Z"/>', save: '<path d="M5 4h11l3 3v13H5ZM8 4v5h7V4M8 20v-6h8v6"/>', tree: '<rect x="3.500" y="9.500" width="6" height="5" rx="1"/><rect x="15" y="4" width="5.500" height="4" rx="1"/><rect x="15" y="16" width="5.500" height="4" rx="1"/><path d="M9.500 12H12V6h3M12 12v6h3"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.010M4 12h.010M4 18h.010"/>', report: '<path d="M5 4h14v16H5ZM8.500 16v-3M12 16V9M15.500 16v-5"/>', download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', edit: '<path d="m5 19 1-4L16.500 4.500l3 3L9 18Z"/>', search: '<circle cx="10.500" cy="10.500" r="5.500"/><path d="m15 15 5 5"/>', wave: '<path d="M3 16c3 0 3-8 6-8s3 8 6 8 3-8 6-8"/>', play: '<path d="M8 5.5v13l10.5-6.5Z"/>', pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>', prev: '<path d="m14 6-6 6 6 6"/>', next: '<path d="m10 6 6 6-6 6"/>', end: '<path d="m7 6 6 6-6 6M17 6v12"/>',
  filter: '<path d="M4 5h16l-6 7.500V19l-4-2v-4.500Z"/>', pulse: '<path d="M3 12h4l2.500-6 4 12 2.500-6h5"/>', steps: '<path d="M4 19.500v-4h4.500v-4H13v-4h4.500V4H21"/>', enter: '<path d="M14 4h5v16h-5M4 12h11M11 8l4 4-4 4"/>', exit: '<path d="M10 4H5v16h5M9 12h11M16 8l4 4-4 4"/>', target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.500"/>', fall: '<path d="M4 4.500V19.500h16M8 8l4 5 3-2 4.500 5M19.500 12.500V16H16"/>', swap: '<path d="M5 8h13M14.500 4.500 18 8l-3.500 3.500M19 16H6M9.500 12.500 6 16l3.500 3.500"/>', book: '<path d="M5 18V6a2 2 0 0 1 2-2h12v12H7a2 2 0 0 0 0 4h12v-4M9 8h6"/>', gauge: '<path d="M4 17.500a8.500 8.500 0 1 1 16 0M12 15.500l3.500-5"/><circle cx="12" cy="16" r="1.200"/>', layers: '<path d="m12 4-8 4 8 4 8-4ZM4 12l8 4 8-4M4 16l8 4 8-4"/>', sliders: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>', receipt: '<path d="M6 4h12v16l-3-2-3 2-3-2-3 2ZM9 8.500h6M9 12.500h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>', moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
  layout: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M12.5 4.5v15M12.5 12h8"/>', popout: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', gear: '<path d="m8 3-5 9 5 9h8l5-9-5-9Z"/><circle cx="12" cy="12" r="3"/>',
  table: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 10h17M3.5 14.5h17M10 5v14"/>', chart: '<path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-7"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.4"/>', star: '<path d="m12 4 2.4 5 5.6.7-4.100 3.800 1.100 5.500L12 16.300 7 19l1.100-5.500L4 9.700 9.600 9Z"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7a4 4 0 0 1 8 0v3.500"/>', unlock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V7a4 4 0 0 1 7.500-2"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/>', check: '<path d="m5 12.500 4.500 4.500L19 7"/>', warn: '<path d="M12 4 3 19.500h18ZM12 10v4.500M12 17v.100"/>', data: '<ellipse cx="12" cy="6" rx="7.500" ry="2.800"/><path d="M4.500 6v12c0 1.500 3.400 2.800 7.500 2.800s7.500-1.300 7.500-2.800V6M4.500 12c0 1.500 3.400 2.800 7.500 2.800s7.500-1.300 7.500-2.800"/>', calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="2"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>'
};
export function icon(name, size = 16) { const el = s('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }); el.innerHTML = ICONS[name] || ''; if (name === 'grip' || name === 'more') el.setAttribute('fill', 'currentColor'); return el; }
export const iconButton = (name, label, onclick, props = {}) => h('button.icon-btn', { type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(name));

// ---------- numbers ----------
export const dash = '—';
const ok = x => typeof x === 'number' && Number.isFinite(x);
// A real minus sign, and never "minus nothing".
export const num = (x, d = 2) => ok(x) ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/^-/, m => Math.abs(x) * 10 ** d < 0.5 ? '' : '−') : dash;
export const pct = (x, d = 1) => ok(x) ? num(x * 100, d) + '%' : dash;
// A value that rounds to zero gets no sign.
export const signed = (x, d = 1, unit = '') => { if (!ok(x)) return dash; const n = num(Math.abs(x), d); return (/[1-9]/.test(n) ? x > 0 ? '+' : '−' : '') + n + unit; };
export const change = (x, d = 1) => ok(x) ? signed(x * 100, d, '%') : dash;
export const times = (x, d = 1) => ok(x) ? num(x, d) + ' 倍' : dash;
export const price = x => ok(x) ? num(x, x >= 1 ? 2 : 4) : dash;
export const big = x => ok(x) ? Math.abs(x) >= 1e8 ? num(x / 1e8, 1) + ' 亿' : Math.abs(x) >= 1e4 ? num(x / 1e4, Math.abs(x) >= 1e6 ? 0 : 1) + ' 万' : num(x, 0) : dash;
export const tone = x => ok(x) && x !== 0 ? x > 0 ? 'up' : 'down' : '';
export const delta = (x, d = 1) => { const text = change(x, d); return h('span.n', { className: 'n ' + (text[0] === '+' ? 'up' : text[0] === '−' ? 'down' : '') }, text); };

// ---------- floating pieces ----------
export function popup(anchor, content, { width, align = 'left', onClose } = {}) {
  const box = h('div.popup', { popover: 'auto', style: { width: width && width + 'px' } }, content);
  document.body.append(box);
  const place = () => {
    const a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect(), left = align === 'right' ? a.right - b.width : a.left, below = a.bottom + 5;
    box.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, left)) + 'px';
    box.style.top = Math.max(8, below + b.height > innerHeight - 8 ? Math.max(8, a.top - b.height - 5) : below) + 'px';
  };
  box.addEventListener('toggle', e => { if (e.newState === 'closed') { anchor.setAttribute('aria-expanded', 'false'); box.remove(); onClose?.(); } });
  box.showPopover(); place(); anchor.setAttribute('aria-expanded', 'true');
  return { box, place, close: () => box.isConnected && box.hidePopover() };
}
// items: { label, hint, icon, checked, danger, disabled, run } | { title } | '-'
export function menu(anchor, items, options = {}) {
  const list = h('div.menu', { role: 'menu' });
  const p = popup(anchor, list, options);
  for (const item of items.filter(Boolean)) {
    if (item === '-') { if (list.lastElementChild && list.lastElementChild.tagName !== 'HR') list.append(h('hr')); continue; }
    if (item.title) { list.append(h('div.menu-title', item.title)); continue; }
    list.append(h('button', { type: 'button', role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': item.checked === undefined ? null : String(item.checked), className: item.danger ? 'danger' : '', disabled: item.disabled, onclick: () => { p.close(); item.run?.(); } },
      h('span.menu-icon', item.swatch ? h('i.swatch', { style: { background: item.swatch } }) : item.checked ? icon('check', 14) : item.icon ? icon(item.icon, 14) : null), h('span.menu-label', item.label, item.note && h('small', item.note)), item.hint && h('kbd', item.hint)));
  }
  list.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const all = [...list.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
    all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  });
  p.place(); list.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  return p;
}
// The same menu where the pointer is, for a right click.
export const menuAt = (e, items) => { e.preventDefault(); return menu({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }), setAttribute() {} }, items); };
export function download(name, text, type = 'application/json') { const url = URL.createObjectURL(new Blob([text], { type })); h('a', { href: url, download: name.replace(/[\\/:*?"<>|]/g, '-') }).click(); setTimeout(() => URL.revokeObjectURL(url), 600000); }
export function modal(title, body, { actions = [], wide = false } = {}) {
  return new Promise(resolve => {
    let answer = null;
    const dialog = h('dialog.modal', { className: 'modal' + (wide ? ' wide' : '') }), close = value => { answer = value; dialog.close(); };
    const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); const main = actions.find(a => a.main); if (main) act(main); } }, h('header', h('h2', title), iconButton('close', '关闭', () => close(null))), h('div.modal-body', typeof body === 'function' ? body(close) : body));
    async function act(a) { const value = a.run ? await a.run() : 'value' in a ? a.value : true; if (value !== undefined) close(value); }
    if (actions.length) form.append(h('footer', actions.map(a => h('button', { type: a.main ? 'submit' : 'button', className: a.main ? 'btn cta' : a.danger ? 'btn danger' : 'btn', onclick: a.main ? null : () => act(a) }, a.label))));
    dialog.append(form); document.body.append(dialog);
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    dialog.addEventListener('mousedown', e => { if (e.target === dialog) close(null); });
    dialog.showModal(); (dialog.querySelector('[autofocus]') || dialog.querySelector('.modal-body input, .modal-body textarea, footer .cta'))?.focus();
  });
}
export function toast(text, { kind = '', action, stay = 4200 } = {}) {
  let host = document.querySelector('.toasts');
  if (!host) document.body.append(host = h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
  const el = h('div.toast', { className: 'toast ' + kind }, h('span', text), action && h('button', { type: 'button', onclick: () => { action.run(); el.remove(); } }, action.label));
  host.append(el); setTimeout(() => el.remove(), stay);
  return el;
}

// ---------- controls ----------
export const field = (label, control, note) => h('label.field', h('span', label), control, note && h('small', note));
export function select(options, value, onchange, props = {}) { const el = h('select', { onchange: () => onchange?.(options[el.selectedIndex].value), ...props }, options.map(o => h('option', { value: String(o.value), selected: o.value === value, disabled: o.disabled }, o.label))); return el; }
export function number(value, { min, max, step = 'any', unit, onchange, label, width } = {}) {
  // The browser counts steps from the minimum; when the value does not lie on that ladder it counts from zero.
  const rung = (value - min) / step, even = step === 'any' || Math.abs(rung - Math.round(rung)) < 1e-6;
  const input = h('input', { type: 'number', value, min: even ? min : undefined, max, step, 'aria-label': label, inputmode: 'decimal', style: { width }, onchange: () => { let v = Number(input.value); if (input.value === '' || !Number.isFinite(v)) { input.value = value; return; } if (min !== undefined) v = Math.max(min, v); if (max !== undefined) v = Math.min(max, v); input.value = value = v; onchange?.(v); } });
  return h('span.number', input, unit && h('small', unit));
}
export function slider(value, { min = 0, max = 100, step = 1, label, disabled, oninput } = {}) {
  const el = h('input.slider', { type: 'range', min, max, step, value, disabled, 'aria-label': label, oninput: () => { place(); oninput?.(+el.value); } });
  const place = () => el.style.setProperty('--at', max > min ? (el.value - min) / (max - min) : 0);
  place(); return el;
}
export function segmented(options, value, onchange, label) {
  const el = h('div.segmented', { role: 'group', 'aria-label': label });
  const set = v => { for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.value === String(v))); };
  el.append(...options.map(o => h('button', { type: 'button', data: { value: String(o.value) }, title: o.title, disabled: o.disabled, onclick: () => { set(o.value); onchange(o.value); } }, o.label)));
  set(value); el.set = set;
  return el;
}
export const tag = (text, kind = '', title) => h('span.tag', { className: 'tag ' + kind, title }, text);
export const stat = (label, value, note, kind = '') => h('div.stat', h('span', label), h('b', { className: kind }, value), note && h('small', note));
export const empty = (text, ...more) => h('div.empty', h('p', text), more);

// columns: [{ key, label, value(row), cell(row), align, title, width, sort:false }]
export function table({ columns, rows, sort, onSort, onRow, selected, key = r => r.id, className = '' }) {
  let order = sort || null;
  const head = h('tr'), body = h('tbody'), el = h('table.grid-table', { className: 'grid-table ' + className }, h('thead', head), body);
  const column = id => columns.find(c => c.key === id);
  function draw() {
    head.replaceChildren(...columns.map(c => {
      const on = order?.key === c.key, can = c.sort !== false;
      return h('th', { className: c.align || '', title: c.title, 'aria-sort': on ? order.dir > 0 ? 'ascending' : 'descending' : null, style: { width: c.width } }, can ? h('button', { type: 'button', onclick: () => { order = { key: c.key, dir: on ? -order.dir : c.first ?? -1 }; onSort?.(order); draw(); } }, c.label, on && h('i', order.dir > 0 ? '↑' : '↓')) : c.label);
    }));
    let list = rows; const by = order && column(order.key);
    if (by) { const get = by.value || (r => r[by.key]); list = [...rows].sort((a, b) => { const x = get(a), y = get(b), nx = x === null || x === undefined || Number.isNaN(x), ny = y === null || y === undefined || Number.isNaN(y); return nx || ny ? nx - ny : (typeof x === 'string' ? x.localeCompare(y, 'zh') : x - y) * order.dir; }); }
    body.replaceChildren(...list.map(r => h('tr', { tabIndex: onRow ? 0 : null, data: { key: key(r) }, 'aria-selected': selected !== undefined ? String(key(r) === selected) : null, onclick: onRow && (e => { if (!e.target.closest('button,a,input')) onRow(r); }), onkeydown: onRow && (e => { if (e.key === 'Enter') onRow(r); if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); const next = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling; next?.focus(); next?.click(); } }) }, columns.map(c => h('td', { className: c.align || '' }, c.cell ? c.cell(r) : r[c.key])))));
  }
  draw();
  return { el, select(id) { selected = id; for (const tr of body.children) tr.setAttribute('aria-selected', String(tr.dataset.key === String(id))); }, update(next) { rows = next; draw(); }, get order() { return order; } };
}
