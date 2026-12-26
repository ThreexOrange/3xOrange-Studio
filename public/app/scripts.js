// Indicators and strategies written in the studio, as every part of the interface deals with them:
// make a new one, open its code, save it, put an indicator on a chart.
import { api, clock, notice, store, studio } from './state.js';
import { download, h, modal, number, segmented, select, toast } from './ui.js';
import { TEMPLATES } from './templates.js';

export const KIND = { indicator: '指标', strategy: '策略' };
export const scriptsOf = kind => (studio.dataset.scripts || []).filter(x => !kind || x.kind === kind);
export const scriptOf = id => scriptsOf().find(x => x.id === id);
// The indicators a colour group has on its charts.
export const drawnOn = link => (link.get('indicators') || []).filter(id => scriptOf(id)?.kind === 'indicator');
export const show = (link, id, on) => link.set('indicators', [...drawnOn(link).filter(x => x !== id), ...(on ? [id] : [])]);

export function adopt({ list, scripts }) { Object.assign(studio.dataset, { strategies: list, scripts }); notice.send('strategies'); }
export async function save(id, code, symbol) { const d = await api.post('script/save', { id, code, symbol, day: clock.date }); adopt(d); notice.send('scripts', d.script.id); return d; }

// Asks for kind, name and a starting point; the new one exists as soon as this returns.
export async function create(ctx, { kind = 'indicator', code } = {}) {
  if (!code) {
    const fresh = k => `我的${KIND[k]} ${scriptsOf(k).length + 1}`, name = h('input', { value: fresh(kind), maxLength: 40, autofocus: true, 'aria-label': '名称' }), list = h('div.template-list', { role: 'radiogroup', 'aria-label': '从哪里开始' }), what = h('p.note'); let pick;
    const draw = () => { const all = TEMPLATES.filter(t => t.kind === kind); pick = all[0]; what.textContent = kind === 'indicator' ? '指标只在图上画线、画区、标记和提示。' : '策略有进出场，能回放对错、出报告、比较版本。'; list.replaceChildren(...all.map(t => h('label.template', h('input', { type: 'radio', name: 'template', checked: t === pick, onchange: () => { pick = t; } }), h('span', h('b', t.name), h('small', t.note))))); };
    draw(); const kinds = segmented(Object.entries(KIND).map(([value, label]) => ({ value, label })), kind, next => { if (name.value === fresh(kind)) name.value = fresh(next); kind = next; draw(); }, '类型');
    if (!await modal('新建', [h('div.row.create-kind', kinds, what), h('label.field', h('span', '名称'), name), list, h('p.note', '代码只存在这台电脑上。')], { actions: [{ label: '取消', value: null }, { label: '新建', main: true, run: () => name.value.trim() ? true : undefined }] })) return null;
    code = pick.code.replace('名称', () => name.value.trim().replace(/['\\]/g, ''));
  }
  try { return (await save(undefined, code, ctx.link.get('symbol'))).script; } catch (error) { toast(error.message, { kind: 'bad' }); return null; }
}
export const edit = (ctx, id, line) => ctx.open('editor', { settings: { id, line } });
export async function createAndEdit(ctx, kind) { const made = await create(ctx, { kind }); if (made) edit(ctx, made.id); return made; }
export const exportFile = x => download(`${x.name}.js`, x.code, 'text/javascript');
export const looksLikePine = text => /^\s*\/\/\s*@version\s*=/m.test(text) || /^\s*(indicator|strategy)\s*\([^)]*\boverlay\s*=/m.test(text);
export const importFile = ctx => new Promise(done => h('input', { type: 'file', accept: '.js,.txt,text/javascript,text/plain', oncancel: () => done(null), onchange: async e => {
  const text = await e.target.files[0].text();
  if (looksLikePine(text)) { toast('这是 TradingView 的 Pine 代码，不能直接运行，要先改写。对照写法在编辑器的“函数说明”最后。', { kind: 'bad', stay: 9000 }); done(null); return; }
  done(await create(ctx, { code: text }));
} }).click());

// What can be set right at the chart. For a strategy only what it draws: its numbers belong to its versions.
export function inputs(x, changed) {
  const key = `script:${x.id}:inputs`, now = store.get(key, {}), put = async (id, v) => { now[id] = v; store.set(key, now); await store.push(key); changed(); };
  return [...(x.kind === 'indicator' ? x.params.map(p => h('label.input-row', h('span', p.name), p.options ? select(p.options.map((label, value) => ({ value, label })), now[p.id] ?? p.value, v => put(p.id, Number(v)), { 'aria-label': p.name }) : number(now[p.id] ?? p.value, { min: p.min, max: p.max, step: p.step, unit: p.unit, label: p.name, onchange: v => put(p.id, v) }))) : []),
    ...x.switches.map(w => h('label.input-row.is-switch', h('input', { type: 'checkbox', checked: now[w.id] ?? w.value, onchange: e => void put(w.id, e.target.checked) }), h('span', w.name)))];
}
export const hasInputs = x => !!x && (x.switches.length > 0 || x.kind === 'indicator' && x.params.length > 0);
