// A small code editor: a plain text field over a coloured copy of the same text. The field keeps
// everything the browser knows about typing, undo and input methods.
import { h } from '/app/ui.js';
import { indent, pieces } from './words.js';

export function createCode({ onInput, onSave }) {
  const area = h('textarea.code-text', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off', 'aria-label': '代码' }), copy = h('pre.code-copy', { 'aria-hidden': 'true' }), gutter = h('div.code-gutter', { 'aria-hidden': 'true' }), el = h('div.code', gutter, h('div.code-page', copy, area));
  let lines = 0, wrong = null;
  function draw() {
    copy.replaceChildren(...pieces(area.value).map(([kind, s]) => kind ? h('span', { className: 'c-' + kind }, s) : s), '\n');
    const n = area.value.split('\n').length; if (n !== lines) { lines = n; gutter.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', i + 1))); el.style.setProperty('--digits', String(n).length); mark(wrong); }
  }
  const move = () => { copy.style.transform = `translate(${-area.scrollLeft}px,${-area.scrollTop}px)`; gutter.style.transform = `translateY(${-area.scrollTop}px)`; };
  function mark(line) { wrong = line; for (const x of gutter.querySelectorAll('.is-wrong')) x.classList.remove('is-wrong'); if (line) gutter.children[line - 1]?.classList.add('is-wrong'); }
  // Through the browser's own command, so that Ctrl+Z can take it back.
  const type = text => { area.focus(); if (!document.execCommand('insertText', false, text)) { area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end'); area.dispatchEvent(new Event('input')); } };
  const whole = f => { const { value, selectionStart: a, selectionEnd: b } = area, from = value.lastIndexOf('\n', a - 1) + 1, end = value.indexOf('\n', Math.max(a, b - 1)), to = end < 0 ? value.length : end, old = value.slice(from, to), next = f(old.split('\n')).join('\n'); area.setSelectionRange(from, to); type(next); area.setSelectionRange(from, from + next.length); };
  area.addEventListener('input', () => { draw(); onInput(area.value); }); area.addEventListener('scroll', move);
  area.addEventListener('keydown', e => {
    const ctrl = e.ctrlKey || e.metaKey; if (e.isComposing) return;
    if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); onSave(); }
    else if (ctrl && e.key === '/') { e.preventDefault(); whole(rows => rows.every(r => !r.trim() || /^\s*\/\//.test(r)) ? rows.map(r => r.replace(/^(\s*)\/\/ ?/, '$1')) : rows.map(r => r.trim() ? r.replace(/^(\s*)/, '$1// ') : r)); }
    else if (e.key === 'Tab' && !ctrl && !e.altKey) { e.preventDefault(); const many = area.value.slice(area.selectionStart, area.selectionEnd).includes('\n'); if (e.shiftKey) whole(rows => rows.map(r => r.replace(/^ {1,2}/, ''))); else if (many) whole(rows => rows.map(r => r && '  ' + r)); else type('  '); }
    else if (e.key === 'Enter' && !ctrl && !e.shiftKey && !e.altKey) { e.preventDefault(); const lead = indent(area.value.slice(0, area.selectionStart)); type('\n' + lead); if (/^[})\]]/.test(area.value.slice(area.selectionStart)) && lead.length >= 2) { const at = area.selectionStart; type('\n' + lead.slice(2)); area.setSelectionRange(at, at); } reveal(); }
    // Out of the field with the keyboard alone: Escape, then Tab.
    else if (e.key === 'Escape') { e.stopPropagation(); area.blur(); }
  });
  function reveal() { const row = area.value.slice(0, area.selectionStart).split('\n').length - 1, tall = 19; if (row * tall < area.scrollTop) area.scrollTop = row * tall; else if ((row + 2) * tall > area.scrollTop + area.clientHeight) area.scrollTop = (row + 2) * tall - area.clientHeight; }
  return {
    el, area, mark, insert: type,
    get value() { return area.value; }, set value(text) { area.value = text; draw(); area.scrollTop = area.scrollLeft = 0; area.setSelectionRange(0, 0); move(); },
    go(line) { const rows = area.value.split('\n'), from = rows.slice(0, line - 1).reduce((n, r) => n + r.length + 1, 0); area.focus(); area.setSelectionRange(from, from + (rows[line - 1]?.length || 0)); area.scrollTop = Math.max(0, (line - 1) * 19 - area.clientHeight / 2); move(); }
  };
}
