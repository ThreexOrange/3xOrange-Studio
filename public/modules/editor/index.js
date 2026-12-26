import { api, strategyOf } from '/app/state.js';
import { col, row } from '/app/presets.js';
import { h, icon, iconButton, menu, modal, tag, toast } from '/app/ui.js';
import { onChart, putOn, STATES } from '/app/signals.js';
import { adopt, create, drawnOn, exportFile, importFile, KIND, save, scriptOf, scriptsOf, show as showIndicator } from '/app/scripts.js';
import { createCode } from './code.js';
import { manual } from './manual.js';

export default {
  title: '代码编辑器', group: '策略', order: 6, icon: 'edit', words: /代码|编辑器|新建策略|新建指标/, desc: '自己写指标和策略：新建、修改、保存、放到图上。代码只存在这台电脑上',
  min: { w: 260, h: 170 }, want: { w: 560, h: 460 }, body: 'flush fixed', defaults: { id: null }, window: { w: 900, h: 760 },
  // An indicator is worked on beside a chart; a strategy brings its report along.
  page: ({ id }, link) => {
    const x = scriptOf(id) || scriptOf(link.get('strategy')) || scriptsOf()[0]; if (!x) return null; const editor = { type: 'editor', settings: { id: x.id } };
    return x.kind === 'indicator' ? { title: x.name, key: 'editor-indicator', link: { indicators: [x.id], strategy: null, pins: [] }, modules: { editor, chart: { type: 'chart' } }, tree: row(['chart', 0.56], ['editor', 0.44]) }
      : { title: `${x.id} ${x.name}`, link: { strategy: x.id, pins: [], indicators: [] }, modules: { editor, chart: { type: 'chart' }, report: { type: 'report' } }, tree: row([col(['chart', 0.62], ['report', 0.38]), 0.56], ['editor', 0.44]) };
  },
  mount(ctx) {
    const { store } = ctx, name = h('button.pick', { type: 'button', title: '打开、新建、导入', onclick: e => files(e.currentTarget) }), keep = h('button.btn.small', { type: 'button', title: '保存并检查（Ctrl+S）', onclick: () => void write() }, '保存'), show = h('button.btn.small.cta', { type: 'button', onclick: () => void toChart() }, '放到图上'), says = h('div.code-says', { role: 'status' }), blank = h('div.empty', h('p', '还没有自己写的指标或策略。'), h('div.row', h('button.btn.cta', { type: 'button', onclick: () => void add('indicator') }, '新建指标'), h('button.btn', { type: 'button', onclick: () => void add('strategy') }, '新建策略'), h('button.btn', { type: 'button', onclick: () => void bring() }, '导入文件')));
    const code = createCode({ onInput: () => { store.set(draft(), code.value === now.code ? null : code.value); dress(); }, onSave: () => void write() }), body = h('div.code-fill', code.el, says); let now = null, busy = false;
    ctx.slot.append(name, h('span.push'), iconButton('book', '函数说明', () => manual(text => code.insert(text)), { class: 'icon-btn small' }), keep, show);
    const draft = () => 'draft:script:' + now.id, changed = () => now && code.value !== now.code, label = x => x.kind === 'strategy' ? `${x.id} ${x.name}` : x.name, isOn = x => (x.kind === 'strategy' ? onChart : drawnOn)(ctx.link).includes(x.id);

    function dress() {
      const x = now?.kind === 'strategy' && strategyOf(now.id), on = now && isOn(now); name.replaceChildren(now ? tag(KIND[now.kind]) : '', h('span', now ? label(now) : '打开'), changed() ? h('i.code-dot', { title: '有没保存的改动' }) : '', icon('down', 11));
      // Only what can be done now: nothing to save, no button for it.
      keep.hidden = !changed(); show.hidden = !now || on; keep.classList.toggle('cta', on); keep.disabled = busy; show.disabled = busy || !!x && x.state === 'other'; show.title = x?.state === 'other' ? STATES.other : '';
    }
    function tell(kind, text, line, logs) {
      says.className = 'code-says ' + kind; says.replaceChildren(line ? h('button.link', { type: 'button', title: '跳到这一行', onclick: () => code.go(line) }, text) : h('span', text), ...(logs?.length ? [h('details', h('summary', `log 输出 ${logs.length} 行`), h('pre', logs.join('\n')))] : [])); code.mark(kind === 'bad' ? line : null);
    }
    const judge = (x, test) => { if (x.problem) tell('bad', x.problem, x.line); else if (test?.problem) tell('bad', test.problem, test.line); else if (test) tell('good', x.kind === 'strategy' ? `没有错误。在 ${test.symbol} 的日线上出现 ${test.signals} 次进场信号。` : '没有错误。', null, test.logs); else tell('good', '没有错误。'); };
    async function load(id, line) {
      if (!id) { now = null; ctx.host.replaceChildren(blank); dress(); return; }
      try { const x = await api.get('script', { id }); now = x; } catch (error) { if (error.status !== 404) toast(error.message, { kind: 'bad' }); ctx.save({ id: null }); const first = scriptsOf()[0]; return load(first && first.id !== id ? first.id : null); }
      if (!body.isConnected) ctx.host.replaceChildren(body); code.value = store.get(draft()) ?? now.code; ctx.save({ id }); dress(); if (changed()) tell('', '有没保存的改动，已经恢复。'); else judge(now); if (line) code.go(line);
    }
    async function write() {
      if (!now || busy) return false; busy = true; dress();
      try { const { script, test } = await save(now.id, code.value, ctx.link.get('symbol')); now = script; store.set(draft(), null); judge(script, test); return !script.problem && !test?.problem; }
      catch (error) { tell('bad', error.message); return false; } finally { busy = false; dress(); }
    }
    async function toChart() { if (changed() && !await write()) return; if (now.problem) return; if (!isOn(now)) { if (now.kind === 'strategy') putOn(ctx.link, now.id); else showIndicator(ctx.link, now.id, true); } dress(); }
    // Another one may be opened with changes still unsaved: they are kept and come back.
    const add = async kind => { const x = await create(ctx, { kind }); if (x) await load(x.id); }, bring = async () => { const x = await importFile(ctx); if (x) await load(x.id); };
    function files(anchor) {
      menu(anchor, [{ label: '新建指标…', icon: 'plus', run: () => add('indicator') }, { label: '新建策略…', icon: 'plus', run: () => add('strategy') }, { label: '导入文件…', run: bring }, now && '-', now && { label: '建立副本', run: async () => { const x = await create(ctx, { code: code.value.replace(/((?:strategy|indicator)\(\s*(['"`]))(.*?)(\2)/, '$1$3 副本$4') }); if (x) await load(x.id); } }, now && { label: '导出文件', icon: 'download', run: () => exportFile({ ...now, code: code.value }) }, now?.old.length && { label: '以前保存过的…', run: past }, now && { label: '删除…', danger: true, run: drop },
        '-', ...['indicator', 'strategy'].flatMap(kind => { const all = scriptsOf(kind); return all.length ? [{ title: '我的' + KIND[kind] }, ...all.map(x => ({ label: label(x), note: x.problem ? STATES.broken : store.get('draft:script:' + x.id) ? '有没保存的改动' : '', checked: x.id === now?.id, run: () => void load(x.id) }))] : []; })]);
    }
    async function past() {
      const file = await modal('以前保存过的', close => h('div.layout-list', now.old.map(o => h('div.layout-row', h('button', { type: 'button', onclick: () => close(o.file) }, h('b', new Date(o.at).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }))))))); if (!file) return;
      const { code: text } = await api.get('script', { id: now.id, old: file }); code.value = text; store.set(draft(), text === now.code ? null : text); dress(); tell('', '已经放回编辑器，保存之后才生效。');
    }
    async function drop() {
      if (!await modal(`删除${KIND[now.kind]} ${label(now)}`, h('p.note', '会从列表和图上拿掉。代码仍留在数据文件夹的 scripts/history 里，算过的结果也还在试验记录里。'), { actions: [{ label: '取消', value: null }, { label: '删除', main: true }] })) return;
      try { const id = now.id, left = await api.post('script/remove', { id }); store.set(draft(), null); adopt(left); ctx.notice.send('scripts', id); await load(scriptsOf()[0]?.id); } catch (error) { toast(error.message, { kind: 'bad' }); }
    }
    ctx.on(['strategy', 'pins', 'indicators'], dress); ctx.on('strategies', () => setTimeout(dress, 60));
    ctx.cleanup(ctx.notice.on('scripts', id => { if (!busy && now?.id === id && !changed()) void load(id); }));
    void load(ctx.settings.id || scriptOf(ctx.link.get('strategy'))?.id || scriptsOf()[0]?.id, ctx.settings.line); delete ctx.settings.line;
    return { show: s => { if (s.id && (s.id !== now?.id || s.line)) void load(s.id, s.line); }, menu: () => [{ label: '新建指标…', icon: 'plus', run: () => add('indicator') }, { label: '新建策略…', run: () => add('strategy') }] };
  }
};
