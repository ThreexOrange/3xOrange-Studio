// One self-contained file: the same pieces as on screen, drawn once more on paper width with the
// light colours, every trade below them, and a few lines of script that answer the pointer.
import { studio } from '/app/state.js';
import { change, download, h, num, price, signed, toast, tone } from '/app/ui.js';
import { dateOf } from '/app/research.js';
import { paramText } from '/app/signals.js';
import { about, lists, pictures, title } from './sheet.js';

const fetchTrades = (ctx, d, options) => ctx.api.get('report/trades', { id: d.id, day: d.date, ...options });
const save = (d, kind, end, text, type) => { const name = `${title(d)} ${kind} ${d.date}.${end}`; download(name, text, type); toast(`已导出 ${name}`); };

export async function saveCsv(ctx, d, options) {
  const { rows, names, total } = await fetchTrades(ctx, d, options), cell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : /^[=+\-@]/.test(s) && !Number.isFinite(+s) ? "'" + s : s; };
  const head = ['代码', '名称', '方向', '版本', '买入日', '买入价', '卖出日', '卖出价', '涨跌', 'R', '盈亏', '持有交易日', '最大浮盈', '最大浮亏', '原因'];
  const text = '\ufeff' + [head, ...rows.map(t => [t.id, names[t.id], t.side === -1 ? '卖空' : '买入', t.v, dateOf(t.entryDay), t.entry, t.exitDay === null ? '' : dateOf(t.exitDay), t.exit, t.gain ?? t.now, t.r, t.profit, t.hold, t.up, t.dip, t.why])].map(r => r.map(cell).join(',')).join('\r\n');
  save(d, '成交明细', 'csv', text, 'text/csv'); if (total > rows.length) toast(`只导出了最近 ${rows.length} 笔，共 ${total} 笔`);
}

export async function saveHtml(ctx, d, options) {
  const logo = new DOMParser().parseFromString(await (await fetch('/icon.svg')).text(), 'image/svg+xml').documentElement; logo.setAttribute('width', 18); logo.setAttribute('height', 18);
  const { rows, names, total } = await fetchTrades(ctx, d, options), shown = rows.slice(0, 5000), all = pictures({ ...d, names: { ...d.names, ...names } }), pic = id => { const x = all.find(q => q.id === id), t = x.fig.table?.(); return h('div', { data: { panel: id } }, x.el, t && t.rows.length <= 60 && h('details', h('summary', '数据'), h('table.grid-table', h('thead', h('tr', t.head.map((v, i) => h('th', { className: i ? 'right' : '' }, v)))), h('tbody', t.rows.map(r => h('tr', r.map((v, i) => h('td', { className: i ? 'right n' : '' }, v)))))))); };
  const learns = !!d.legend?.train, list = h('table.grid-table', h('thead', h('tr', ['股票', '方向', '版本', '买入', '买入价', '卖出', '卖出价', '涨跌', d.trades.n && rows.some(t => t.r !== null) ? 'R' : null, '盈亏', '天数', '最大浮盈', '最大浮亏', '原因'].filter(Boolean).map((v, i) => h('th', { className: i > 3 && i < 13 && i !== 5 ? 'right' : '' }, v)))), h('tbody', shown.map(t => h('tr', h('td', h('b', t.id), ' ', names[t.id] !== t.id ? names[t.id] : ''), h('td', t.side === -1 ? '卖空' : '买入'), h('td', t.v), h('td.n', dateOf(t.entryDay)), h('td.right.n', price(t.entry)), h('td.n', t.exitDay === null ? '还拿着' : dateOf(t.exitDay)), h('td.right.n', t.exit === null ? '' : price(t.exit)), h('td.right.n', h('span', { className: t.gain === null ? 'muted' : tone(t.gain) }, change(t.gain ?? t.now))), rows.some(x => x.r !== null) && h('td.right.n', t.r === null ? '' : signed(t.r, 2)), h('td.right.n', t.profit === null ? '' : signed(t.profit, 0)), h('td.right.n', t.hold), h('td.right.n', t.up === null ? '' : change(t.up)), h('td.right.n', t.dip === null ? '' : change(t.dip)), h('td', t.why || '')))));
  const paper = h('main.paper', h('header.paper-head', h('div', h('h1', title(d)), h('p', d.idea)), h('div.paper-brand', logo, '3xOrange Studio', h('small', `导出于 ${new Date().toLocaleString('zh-CN', { hour12: false })}`))),
    d.simulated && h('p.paper-flag', '模拟数据：由程序生成，结果不能说明真实市场。'), h('dl.paper-about', about(d).map(([k, v]) => h('div', h('dt', k), h('dd', v)))), lists(d), h('div.paper-grid', all.map(x => pic(x.id))),
    d.detect.rounds.length > 1 && h('section', h('h2', '训练记录'), h('table.grid-table', h('thead', h('tr', h('th', '轮次'), h('th', '起用'), h('th', learns ? '影响最大的三项' : '参数'), !learns && [h('th.right', '得分：换之前'), h('th.right', '换之后')])), h('tbody', d.detect.rounds.map(r => h('tr', h('td', `第 ${r.n} 轮`), h('td.n', r.day ? r.date : '开始'), h('td', learns ? r.note || '' : Object.entries(r.params || {}).map(([k, v]) => { const p = d.spec.params.find(q => q.id === k); return p ? `${p.name} ${paramText(p, v)}` : `${k} ${v}`; }).join('，')), !learns && [h('td.right.n', r.before === null ? '' : num(r.before, 3)), h('td.right.n', r.score === null ? '' : num(r.score, 3))]))))),
    h('section', h('h2', `成交明细（${shown.length < total ? `最近 ${shown.length} 笔，共 ${total} 笔` : `${total} 笔`}）`), list), h('footer', h('p', '检验只用到研究日期当天收盘之前能看到的数据。过去的结果不保证以后。')));
  const stage = h('div', { style: { position: 'fixed', left: '-9999px', top: '0', width: '1180px', visibility: 'hidden' } }, paper); document.body.append(stage);
  try {
    for (const x of all) x.draw();
    for (const svg of paper.querySelectorAll('svg')) { if (svg.points) svg.dataset.line = JSON.stringify(svg.points()); svg.querySelectorAll('.viz-group[aria-label]').forEach(g => { const t = document.createElementNS(svg.namespaceURI, 'title'); t.textContent = g.getAttribute('aria-label'); g.prepend(t); }); }
    paper.querySelectorAll('.figure-tools,.figure-table[hidden],.viz-tip').forEach(x => x.remove()); paper.querySelectorAll('[tabindex]').forEach(x => x.removeAttribute('tabindex'));
    const doc = `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="generator" content="3xOrange Studio ${studio.version}"><title>${title(d).replace(/[<&]/g, '')} 报告</title><style>${styles(paper)}</style></head><body>${paper.outerHTML}<script>(${pointer})()</script></body></html>`;
    save(d, '报告', 'html', doc, 'text/html');
  } finally { stage.remove(); }
}

// Only the rules that something in the file uses, after the light palette.
function styles(paper) {
  const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }), light = rules.find(r => r.selectorText === 'html.light'), out = [light ? light.cssText.replace('html.light', ':root') : ''];
  const used = sel => { const plain = sel.replace(/::?[a-z-]+(\([^()]*(\([^()]*\))?[^()]*\))?/gi, '').trim(); if (!plain) return false; try { return paper.matches(plain) || !!paper.querySelector(plain); } catch { return false; } };
  for (const r of rules) if (r.selectorText && r !== light && !/^(html|:root|body|\*|::)/.test(r.selectorText) && r.selectorText.split(/,(?![^(]*\))/).some(used)) out.push(r.cssText);
  return `*,*::before,*::after{box-sizing:border-box}:root{--font:Inter,"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif}${out.join('')}
body{margin:0;padding:28px 20px 50px;background:var(--page);color:var(--ink);font:13px/1.5 var(--font)}h1,h2,h3,p,ul,dl,dd,figure{margin:0;padding:0}.paper{max-width:1180px;margin:auto;padding:26px 28px;border-radius:12px;background:var(--card)}.paper svg{max-width:100%}
.paper section{margin-top:22px}.paper .scroll{overflow:visible}.paper .grid-table th{position:static}.tip{position:fixed;z-index:9;padding:6px 10px;border:1px solid var(--line2);border-radius:7px;background:var(--raise);box-shadow:0 6px 20px #0002;font-size:12px;pointer-events:none;white-space:pre}.tip[hidden]{display:none}@media print{body{padding:0;background:none}.paper{padding:0}details{display:none}}@media(max-width:900px){.paper{padding:16px}.paper-grid,.paper .report-lists{grid-template-columns:1fr!important}.paper-grid>div{grid-column:auto!important}.paper table{display:block;overflow-x:auto}}`;
}
// Runs inside the exported file, so it may use nothing from here.
function pointer() {
  const tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true }); document.body.append(tip);
  for (const svg of document.querySelectorAll('svg[data-line]')) {
    const d = JSON.parse(svg.dataset.line), cross = svg.querySelector('.viz-cross');
    svg.addEventListener('pointermove', e => { const b = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / b.width, i = Math.max(0, Math.min(d.n - 1, Math.round(((e.clientX - b.left) * k - d.left) / Math.max(1, d.right - d.left) * (d.n - 1)))), x = d.left + (d.right - d.left) * i / Math.max(1, d.n - 1); if (cross) { cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible'); } tip.textContent = d.x[i] + d.series.map(s => '\n' + s.name + '  ' + s.values[i]).join(''); tip.hidden = false; tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px'; tip.style.top = e.clientY + 14 + 'px'; });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross?.setAttribute('visibility', 'hidden'); });
  }
}
