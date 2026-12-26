// The shell: one bar on top, the board below. Research lives in the modules.
import { api, beforeLeaving, clock, studio, links, news, notice, onDataset, onRemoteDataset, onTrouble, store, useDataset } from './state.js';
import { download, h, icon, iconButton, menu, modal, popup, toast } from './ui.js';
import { createBoard } from './board.js';
import { createContext, problem } from './context.js';
import { layouts } from './layouts.js';
import { build, EMPTY } from './presets.js';
import { grouped } from './aims.js';
import { projects } from './projects.js';
import { colours, desktop, openFolder } from './desktop.js';

const bar = document.getElementById('bar'), host = document.getElementById('board'), solo = new URLSearchParams(location.search).get('solo');
const defs = new Map(), live = new Map();
let board, page = null, saveTimer = 0;

// ---------- modules ----------
async function loadModules() {
  const found = await Promise.all(studio.modules.map(async ({ id, css }) => {
    if (css) document.head.append(h('link', { rel: 'stylesheet', href: `/modules/${id}/style.css` }));
    try { const def = (await import(`/modules/${id}/index.js`)).default; if (!def?.title || !def.mount) throw new Error('index.js 需要默认导出 { title, mount }'); return { group: '其他', order: 50, ...def, id }; }
    catch (error) { console.error(id, error); return { id, title: id, group: '其他', order: 99, desc: '载入失败', mount() { throw error; } }; }
  }));
  for (const d of found.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))) defs.set(d.id, d);
}
const missing = type => ({ id: type, title: type || '模块', desc: '', mount() { throw new Error(`没有找到模块“${type}”，它的文件夹可能已经移走`); } });
const definition = type => defs.get(type) || missing(type);

const hooks = {
  definition, modules: () => [...defs.values()],
  async mount(id, body, slot) {
    const record = () => board.space.modules[id], def = definition(record().type);
    const unit = createContext({ id, def, host: body, slot, compact: !page || !page.single, hooks: { record, changed: hooks.changed, modules: hooks.modules, open, enter: openPage, paged: type => !!page && !page.single && (page.named || type !== page.type), retitle: text => { board.retitle(id, text); if (page?.single) { page.title = text; const now = bar.querySelector('.page-title'); if (now) now.textContent = text; } } } });
    live.set(id, unit);
    try { unit.handle = await def.mount(unit.ctx) || {}; }
    catch (error) { console.error(error); if (live.get(id) === unit) body.replaceChildren(problem(error, () => { hooks.unmount(id); void hooks.mount(id, body, slot); })); }
  },
  unmount(id) { live.get(id)?.dispose(); live.delete(id); },
  relink(id, before) { live.get(id)?.relink(before); },
  menuFor: id => live.get(id)?.handle?.menu?.(),
  enter(id) { if (!page || !page.single) openPage(board.space.modules[id].type, { from: id }); },
  popout(id) { const m = board.space.modules[id], key = 'solo:' + id; store.set(key, { type: m.type, channel: m.channel === 'P' ? 'A' : m.channel, settings: m.settings || {} }); const { w = 960, h = 640 } = definition(m.type).window || {}; void store.push(key)?.then(() => window.open('/?solo=' + encodeURIComponent(id), 'studio-' + id, `popup,width=${w},height=${h}`)); },
  changed() { clearTimeout(saveTimer); saveTimer = setTimeout(keepNow, 150); },
  crowded: () => toast('卡片有点挤了，可以关掉暂时不用的，或者把窗口放大。')
};
function keepNow() {
  clearTimeout(saveTimer); saveTimer = 0; if (!board?.space) return;
  if (solo) { if (page?.root) store.set('solo:' + solo, { ...board.space.modules[solo] }); }
  else if (page) { if (!page.single) store.set('page:' + (page.parts.key || page.type), { tree: board.space.tree, sizes: 1 }); }
  else layouts.touch(board.space);
}

// Going to a module: use the one on screen, otherwise it appears in the bottom right corner.
function open(type, { from, settings, link, title, preview = false } = {}) {
  if (solo) return null;
  const channel = board.space.modules[from]?.channel, has = () => board.find(m => m.type === type);
  if (page && (page.single || !has())) do leave({ keep: ['symbol', 'strategy'] }); while (page && !has());
  const near = page ? page.group : channel && channel !== 'P' ? channel : 'A';
  for (const [key, value] of Object.entries(link || {})) links.set(near, key, value);
  const fits = m => m.type === type && (type !== 'topic' && type !== 'strategy' || JSON.stringify(m.settings?.id ?? null) === JSON.stringify(settings?.id ?? null)), found = board.find(m => fits(m) && m.channel === near) || board.find(fits);
  if (found) { live.get(found)?.handle?.show?.(settings || {}); board.flash(found); return found; }
  return board.insert(type, { settings, channel: near, title, preview });
}

// ---------- the page of one module ----------
// The board steps aside while a module is studied on its own; coming back finds it as it was. A
// page stays in the colour group it was opened from, so a stock picked there is on the board too.
// The page of a strategy and a blind test look at something of their own: they get group P.
function openPage(type, { from, settings, link } = {}) {
  keepNow(); clock.stop(); const at = page?.root ? null : page;
  // Going further in from a page of several modules: that page is where the way back leads.
  const back = at && !at.single ? at : null, main = at ? at.main : board.space; if (back) back.parts.modules = kept(back.parts.modules, board.space.modules);
  const def = definition(type), rec = board.space.modules[from], same = rec?.type === type, given = { ...same ? rec.settings : {}, ...settings }, near = rec?.channel || at?.group || 'A', parts = back?.type === type ? null : def.page?.(given, { get: key => links.get(near, key) });
  const own = !!(parts?.link || link || rec && !rec.channel), group = own ? 'P' : near, part = parts && Object.keys(parts.modules).find(k => parts.modules[k].type === type);
  if (own) links.enter(near, { ...rec && !rec.channel && rec.settings?.own, ...parts?.link, ...link });
  const id = same ? from : type + '-page';
  page = { type, group, parts, main, back, title: parts?.title || rec?.title || def.title, single: !parts, named: !!parts?.link?.strategy, source: same && (part || !parts) ? { id: from, rec, now: part || id } : null };
  if (parts) showParts(); else board.open({ tree: { id }, modules: { [id]: { type, channel: group, settings: structuredClone(given) } } });
  dress();
}
const dress = () => { document.body.classList.toggle('is-single', !!page?.single && !page.root); document.body.classList.toggle('is-solo', !!page?.root); bar.hidden = !!page?.root; drawBar(); };
const kept = (modules, now) => Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, { ...m, settings: structuredClone(now[id]?.settings || m.settings || {}) }]));
const covers = (tree, modules) => { const ids = n => n.id ? [n.id] : n.kids.flatMap(ids), all = ids(tree); return all.length === Object.keys(modules).length && all.every(id => modules[id]); };
function showParts() {
  const { parts, group, type } = page, mine = store.get('page:' + (parts.key || type));
  board.open({ tree: mine?.tree && covers(mine.tree, parts.modules) ? mine.tree : parts.tree, modules: Object.fromEntries(Object.entries(parts.modules).map(([id, m]) => [id, { channel: group, settings: {}, ...structuredClone(m) }])) });
}
function leave({ keep } = {}) {
  if (!page || page.root) return;
  const { main, source, back, group } = page;
  if (source) { const now = board.space.modules[source.now]; if (now) source.rec.settings = structuredClone(now.settings); }
  if (keep && group === 'P') for (const key of keep) if (links.get('P', key) !== undefined) links.set('A', key, links.get('P', key));
  if (back) { page = back; if (source) back.parts.modules = kept(back.parts.modules, { [source.id]: source.rec }); showParts(); dress(); return; }
  page = solo ? { single: true, root: true } : null; board.open(main); dress(); if (source) keepNow();
}

// ---------- layouts ----------
// Opening a layout brings its data set along; starting the studio goes on with the one used last.
async function useLayout(id, { stay = false, ...options } = {}) {
  while (page) leave();
  keepNow(); const space = layouts.open(id, options);
  if (!stay && space.dataset && space.dataset !== studio.dataset.id && studio.datasets.some(d => d.id === space.dataset)) try { const next = await api.post('dataset', { id: space.dataset }); await firstLook(next.dataset); useDataset(next, { announce: false }); } catch (error) { if (error.status === 409) wait(space.dataset); toast(error.message, { kind: 'bad' }); }
  for (const [c, x] of Object.entries(space.links || {})) { if (studio.byId.has(String(x.symbol).split('/')[0])) links.set(c, 'symbol', x.symbol); if (studio.dataset.strategies.some(s => s.id === x.strategy)) links.set(c, 'strategy', x.strategy); links.set(c, 'pins', (x.pins || []).filter(p => studio.dataset.strategies.some(s => s.id === p))); links.set(c, 'indicators', (x.indicators || []).filter(p => studio.dataset.scripts.some(s => s.id === p))); }
  board.open(space); drawBar();
}
const ask = async (title, value = '', label = '布局名称') => { const input = h('input', { value, maxLength: 20, autofocus: true, 'aria-label': label }); const ok = await modal(title, h('label.field', h('span', label), input), { actions: [{ label: '取消', value: null }, { label: '好', main: true, run: () => input.value.trim() || undefined }] }); return ok || null; };
async function newLayout() { const name = await ask('新建布局', '布局 ' + (layouts.list().length + 1)); if (name) void useLayout(layouts.add(name, build(EMPTY))); }
function saveLayout() { layouts.save(); toast(`“${layouts.name}”已保存`); }
async function chooseLayout() {
  const list = h('div.layout-list');
  void modal('打开布局', close => {
    const draw = () => list.replaceChildren(...layouts.list().map(x => h('div.layout-row', { className: 'layout-row' + (x.id === layouts.id ? ' is-now' : '') }, h('button', { type: 'button', onclick: () => { close(null); if (x.id !== layouts.id) void useLayout(x.id); } }, h('b', x.name), h('small', `${layouts.count(x.id)} 个模块` + (x.at ? ` · ${new Date(x.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 保存` : ''))), x.id === layouts.id ? h('span.muted', '正在用') : iconButton('close', `删除“${x.name}”`, e => { const b = e.currentTarget; if (b.armed) { layouts.remove(x.id); draw(); } else { b.armed = true; b.title = '再点一次删除'; b.classList.add('is-armed'); setTimeout(() => { b.armed = false; b.classList.remove('is-armed'); }, 2500); } }))));
    draw(); return list;
  });
}
function importLayout() { const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => { try { void useLayout(layouts.read(await input.files[0].text())); toast('布局已导入'); } catch { toast('这不是 3xOrange Studio 的布局文件', { kind: 'bad' }); } } }); input.click(); }
const layoutMenu = anchor => menu(anchor, [
  { label: '保存布局', icon: 'save', hint: 'Ctrl S', run: saveLayout }, { label: '自动保存', checked: layouts.auto, run: () => { layouts.auto = !layouts.auto; } }, { label: '另存为…', run: async () => { const name = await ask('另存为', layouts.name + ' 副本'); if (name) { layouts.saveAs(name); toast(`已另存为“${name}”`); } } }, { label: '重命名…', run: async () => { const name = await ask('重命名', layouts.name); if (name) layouts.rename(name); } }, '-',
  { label: '新建布局…', icon: 'plus', run: newLayout }, { label: '打开布局…', icon: 'layout', run: chooseLayout }, { label: '还原到上次保存', disabled: !layouts.dirty, run: () => { const old = structuredClone(board.space), id = layouts.id; void useLayout(id, { saved: true }); toast('已还原', { stay: 8000, action: { label: '撤销', run: () => { board.open(old); keepNow(); } } }); } }, '-',
  { label: '撤销移动', icon: 'undo', hint: 'Ctrl Z', disabled: !board.canUndo, run: board.undo }, { label: '重做', hint: 'Ctrl Shift Z', disabled: !board.canRedo, run: board.redo }, '-',
  { label: '导出布局文件', icon: 'download', run: () => download(`3xOrange Studio-${layouts.name}.json`, layouts.file()) }, { label: '导入布局文件…', run: importLayout }, '-',
  ...layouts.list().filter(x => x.id !== layouts.id).slice(-5).map((x, i) => [!i && { title: '换到' }, { label: x.name, icon: 'layout', run: () => void useLayout(x.id) }]).flat()], { align: 'right' });

// A file dropped anywhere is opened as what it is: a layout, or an outline from a mind-map program.
// Without this the window would leave the studio and show the file instead.
async function dropped(file) {
  try {
    if (/\.json$/i.test(file.name)) { const text = await file.text(); if (text.includes('"3xorange-studio"')) { void useLayout(layouts.read(text)); toast('布局已导入'); return; } }
    const { id, name, n } = await projects.read(file); toast(`“${name}”已导入，${n} 条标题`);
    if (page?.type === 'outline') live.get(Object.keys(board.space.modules)[0])?.handle?.show?.({ project: id }); else open('outline', { settings: { project: id } });
  } catch (error) { toast(error.message, { kind: 'bad' }); }
}
const files = e => [...e.dataTransfer?.types || []].includes('Files');
addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('drop', e => { if (!files(e)) return; e.preventDefault(); if (board && !solo && e.dataTransfer.files[0]) void dropped(e.dataTransfer.files[0]); });

// ---------- library ----------
let shelf = null;
function library(anchor) {
  if (shelf) return shelf.close();
  const mine = studio.dataset.strategies.filter(s => s.state === 'ready' || s.state === 'locked'), item = (def, options, name, note) => { const el = h('button.library-item', { type: 'button', title: note || def.desc, onpointerdown: e => { if (e.button === 0) board.beginAdd(e, def.id, options, () => shelf?.close()); }, onkeydown: e => { if (e.key === 'Enter') { board.insert(def.id, options); shelf?.close(); } } }, icon(def.icon || 'layout', 16), h('span', name || def.title)); return el; };
  const list = h('div.library', h('p', '点一下放到右下角，也可以直接拖到想放的位置。'), grouped([...defs.values()]).map(([g, all]) => [h('h3', g), h('div.library-grid', all.map(d => item(d, {})), g === '策略' && mine.map(s => item(definition('strategy'), { settings: { id: s.id }, title: `${s.id} ${s.name}` }, `${s.id} ${s.name}`, s.idea)))]));
  shelf = popup(anchor, list, { width: 400, align: 'right', onClose: () => { shelf = null; } }); shelf.place();
}

// ---------- top bar ----------
function drawBar() {
  const data = studio.dataset, brand = h('button.brand', { type: 'button', title: '操作说明', onclick: e => about(e.currentTarget) }, h('img', { src: '/icon.svg', alt: '' }), h('span', '3xOrange Studio')), dark = !document.documentElement.classList.contains('light');
  const past = !clock.latest || clock.hidden, chip = past && h('span.replay-chip', icon('replay', 13), h('span', clock.hidden ? '盲测中，日期已隐藏' : '回放 ' + clock.date), iconButton('close', '退出回放，回到最新', () => clock.leave(), { class: 'icon-btn tiny' }));
  const head = page ? [iconButton('back', '返回（Esc）', () => leave()), h('b.page-title', page.title)] : [brand, h('button.bar-btn', { type: 'button', title: '切换数据集', onclick: e => dataMenu(e.currentTarget) }, h('span', data.name), data.kind === 'demo' && h('i.sim', '模拟'), icon('down', 12)), making && (making.run ? h('button.making.is-ready', { type: 'button', onclick: making.run }, making.text) : h('span.making', { title: '好了会提示，这段时间可以照常用别的数据' }, making.text))];
  const tail = page ? [] : [h('button.bar-btn.layout-name', { type: 'button', title: '布局', onclick: e => layoutMenu(e.currentTarget) }, h('span', layouts.name), icon('down', 12)), h('button.bar-btn.save', { type: 'button', title: '保存布局（Ctrl+S）', disabled: !layouts.dirty, onclick: saveLayout }, layouts.dirty ? '保存' : '已保存'), h('button.btn.cta', { type: 'button', id: 'add', onclick: e => library(e.currentTarget) }, icon('plus', 14), '模块')];
  bar.replaceChildren(...[...head.filter(Boolean), chip, h('span.bar-space'), ...tail, iconButton(dark ? 'sun' : 'moon', '切换深浅色', theme)].filter(Boolean));
}
function dataMenu(anchor) {
  const d = studio.dataset, sealed = d.sealedFrom && !d.unsealed && d.dates.at(-1) >= d.sealedFrom;
  menu(anchor, [...studio.datasets.map(x => ({ label: x.name, note: x.kind === 'demo' ? '程序生成，不是真实行情' : x.busy?.text || x.note || (x.from ? `${x.from} 至 ${x.to}` : ''), checked: x.id === d.id, run: () => switchTo(x.id) })), '-', { label: '导入本机行情…', icon: 'plus', run: () => openPage('data') }, { label: '数据说明与封存段', icon: sealed ? 'lock' : 'data', note: sealed ? `${d.sealedFrom} 起已封存` : '', run: () => openPage('data') }]);
}
// A data set that was asked for while it was still being prepared; the bar says how far it is.
let wanted = null, making = null;
function wait(id, text = '整理中…', run) { wanted = run ? null : id; making = id ? { text: `${studio.datasets.find(d => d.id === id)?.name || id} ${text}`, run } : null; drawBar(); }
function progress({ id, busy, ready, failed }) {
  const d = studio.datasets.find(x => x.id === id), name = d?.name || id; if (d) d.busy = busy || null; if (id !== wanted) return;
  if (busy) { making.text = `${name} 整理中，${busy.text}`; const el = bar.querySelector('.making'); if (el) el.textContent = making.text; return; }
  const go = () => void switchTo(id); if (ready) wait(id, '准备好了，打开', go); else wait(null); toast(ready ? `${name} 准备好了` : `${name} 没有准备好：${failed}`, { kind: failed ? 'bad' : '', action: ready && { label: '打开', run: go } });
}
async function switchTo(id) { if (id === studio.dataset.id) return; try { const next = await api.post('dataset', { id }); wait(null); await firstLook(next.dataset); useDataset(next); } catch (error) { if (error.status === 409) wait(id); toast(error.message, { kind: 'bad' }); } }
// A data set opened for the first time starts on the stock that rose most in 20 days.
async function firstLook(dataset) {
  if (store.get('links:' + dataset.id) || dataset.start) { if (dataset.start && !store.get('links:' + dataset.id)) store.set('links:' + dataset.id, Object.fromEntries(['A', 'B', 'C', 'D'].map(c => [c, { symbol: dataset.start }]))); return; }
  try { const { rows } = await api.get('watch', { day: store.get('clock:' + dataset.id) }), pick = rows.filter(r => !r.stale).sort((a, b) => b.ret20 - a.ret20)[0]; if (pick) store.set('links:' + dataset.id, Object.fromEntries(['A', 'B', 'C', 'D'].map(c => [c, { symbol: pick.id }]))); } catch {}
}
// The saved state decides; the browser's own memory is only there to be right before the first paint.
function wear(light) {
  document.documentElement.classList.toggle('light', light); try { localStorage.setItem('3xorange-studio:theme', light ? 'light' : 'dark'); } catch {}
  colours(); if (!board) return; drawBar(); for (const unit of live.values()) unit.emit('theme');
}
function theme() { const light = !document.documentElement.classList.contains('light'); store.set('theme', light ? 'light' : 'dark'); wear(light); }

// ---------- help ----------
const HELP = [
  ['移动', '拖卡片的标题栏，放到别的卡片中间是互换，放到边上是插在那一侧。'], ['大小', '拖两张卡片之间的缝，双击缝平分。'], ['点开', '点标题进入这个模块自己的页面，Esc 回来。'],
  ['添加', '点“模块”，新卡片放在右下角；从大纲点开的先占同一个位置，点图钉才会留下。'], ['保存', '布局名旁边的“保存”，或 Ctrl+S。没有保存的改动下次打开还在。'],
  ['回放', '在图上点“回放”，再点一根 K 线作为起点。Shift+→ 前进一根，Shift+← 后退，Shift+↓ 播放或暂停。'], ['撤销', 'Ctrl+Z 撤销卡片的移动、大小、添加和关闭。']
];
const about = anchor => menu(anchor, [{ label: '操作说明', run: help }, desktop && { label: '打开数据文件夹', icon: 'data', run: openFolder }, '-', { title: '版本 ' + studio.version }]);
const help = () => void modal('操作说明', h('dl.help', HELP.map(([k, v]) => [h('dt', k), h('dd', v)])));

// Keys that work everywhere, in a module's own window too.
function keys(e) {
  if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
  const typing = e.target.closest?.('input,textarea,select,[contenteditable]'), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); if (!page && !solo && layouts.dirty) saveLayout(); return; }
  if (typing || e.target.closest?.('.popup')) return;
  if (ctrl && e.key.toLowerCase() === 'z' && !e.target.closest?.('.studio-chart')) { e.preventDefault(); (e.shiftKey ? board.redo : board.undo)(); return; }
  if (ctrl || e.altKey) return;
  if (e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); clock.stop(); clock.step(1); } else if (e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); clock.stop(); clock.step(-1); } else if (e.shiftKey && e.key === 'ArrowDown') { e.preventDefault(); clock.playing ? clock.stop() : clock.play(); }
  else if (e.key === 'Escape' && page && !clock.picking) { e.preventDefault(); leave(); }
}

// ---------- start ----------
async function start() {
  const boot = await api.get('boot');
  store.load(boot.state); Object.assign(studio, { version: boot.version, modules: boot.modules, overlays: boot.overlays });
  wear(store.get('theme', document.documentElement.classList.contains('light') ? 'light' : 'dark') === 'light'); store.on('theme', (rest, value) => wear(value === 'light'));
  await firstLook(boot.dataset); useDataset(boot, { announce: false });
  await loadModules(); news.listen();
  board = createBoard(host, hooks);
  board.blank.append(h('p', '这个布局还是空的'), h('button.btn.cta', { type: 'button', onclick: () => library(document.getElementById('add')) }, '添加模块'));
  news.on('dataset', async ({ id }) => { if (id !== studio.dataset.id) return; const next = await api.get('dataset'), last = clock.latest; Object.assign(studio.dataset, next.dataset); if (last) { clock.day = Math.max(0, studio.dataset.limit - 1); clock.set(studio.dataset.limit); } });
  notice.on('strategies', async () => { const { list, scripts } = await api.get('strategies'); Object.assign(studio.dataset, { strategies: list, scripts }); });
  addEventListener('keydown', keys);
  if (solo) return startSolo();
  await useLayout(store.get('layout'), { stay: true });
  layouts.on(() => { if (!page) drawBar(); });
  // Also after opening the seal or importing again: every module starts over with the new limits.
  onDataset(() => { page = null; board.open(layouts.space); dress(); });
  news.on('market', progress);
}
function startSolo() {
  const m = store.get('solo:' + solo);
  if (!m) { host.append(problem(new Error('这个窗口对应的模块已经不在了'))); return; }
  page = { single: true, root: true }; document.title = `${definition(m.type).title} · 3xOrange Studio`; dress();
  board.open({ modules: { [solo]: m }, tree: { id: solo } });
  onDataset(() => location.reload());
}
let warned = 0;
onTrouble(error => { if (Date.now() - warned > 8000) { warned = Date.now(); toast(error.message, { kind: 'bad' }); } });
onRemoteDataset(async () => { try { useDataset(await api.get('dataset'), { announce: false }); location.reload(); } catch {} });
clock.on(() => { if (board) drawBar(); }); clock.onPlay(() => { if (board) drawBar(); });
beforeLeaving(() => { if (saveTimer) keepNow(); });
start().catch(error => { console.error(error); host.replaceChildren(problem(error, () => location.reload())); });
