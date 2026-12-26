import { download, h, icon, iconButton, menu, menuAt, modal, toast } from '/app/ui.js';
import { crown, edit, fromText, heading, locate, tidy, toMarkdown, toOpml, walk, count } from '/app/outline.js';
import { FILES, projects } from '/app/projects.js';
import { aimOf, jump, pickAim } from '/app/aims.js';
import { SOURCES } from '/app/research.js';
import { createMap } from './map.js';

const ROWS = 12, ROW = 28, NODES = 80;                                 // a list opens as many rows as fit its card, a map this many headings
export default {
  title: '大纲', group: '研究', order: 1, icon: 'tree', desc: '研究项目的大纲，列表或导图都行，点标题打开对应的模块。可以自己新建，也可以导入思维导图文件',
  min: { w: 180, h: 150 }, want: { w: 300, h: 420 }, body: 'flush fixed', defaults: { project: '', view: 'list', wide: 'map' },
  mount(ctx) {
    const set = ctx.settings, key = ctx.compact ? 'view' : 'wide', box = h('div.outline'); ctx.host.append(box);
    let project = projects.get(set.project), look = project && projects.look(project.id), writing = false, map = null, timer = 0;
    const which = iconButton('down', '换项目、新建、导入', e => menu(e.currentTarget, projectMenu()), { class: 'icon-btn small' }), swap = iconButton('tree', '', () => { ctx.save({ [key]: view() === 'map' ? 'list' : 'map' }); draw(); }, { class: 'icon-btn small' }), pen = iconButton('edit', '', () => write(!writing), { class: 'icon-btn small' });
    ctx.slot.append(h('span.outline-bar', which, h('span.push'), swap, pen));
    const view = () => set[key] === 'map' ? 'map' : 'list', of = id => locate(project.nodes, id)?.node;

    // ---------- what is folded ----------
    // Nobody has folded anything yet: open as much as fits a card, from the top.
    let first = { list: new Set(), map: new Set() };
    function openings() {
      const all = count(project.nodes), some = most => { const out = new Set(); if (all <= most) { walk(project.nodes, n => out.add(n.id)); return out; } let room = most - project.nodes.length; for (const n of project.nodes) { if (n.kids.length > room) break; if (n.kids.length) out.add(n.id); room -= n.kids.length; } return out; };
      first = { list: some(Math.max(ROWS, Math.floor((ctx.host.clientHeight - 12) / ROW))), map: some(NODES) };
    }
    const folded = (n, how = view()) => look[how][n.id] ?? !first[how].has(n.id);
    function fold(n, shut = !folded(n)) { const how = view(); look = { ...look, [how]: { ...look[how], [n.id]: shut } }; projects.setLook(project.id, look); draw({ hold: n.id }); }
    function foldAll(shut) { const how = view(), all = {}; walk(project.nodes, n => { if (n.kids.length) all[n.id] = shut; }); look = { ...look, [how]: all }; projects.setLook(project.id, look); map?.fit(); draw(); }

    // ---------- going somewhere ----------
    const lack = n => { const have = ctx.studio.dataset.sources; return !n.needs || !have.length || [...n.needs].every(k => have.includes(k)) ? '' : n.proxy ? '近似' : '缺数据'; };
    const tip = n => { const miss = lack(n) && [...n.needs].filter(k => !ctx.studio.dataset.sources.includes(k)).map(k => SOURCES[k]?.[0] || k).join('、'); return [n.text, miss && (n.proxy ? `没有${miss}，用日线近似` : `这份数据里没有${miss}`), `打开：${aimOf(n, ctx.modules).name}`].filter(Boolean).join('\n'); };
    function go(n) { look = { ...look, at: n.id, ...(n.kids.length && folded(n) && { [view()]: { ...look[view()], [n.id]: false } }) }; projects.setLook(project.id, look); draw({ hold: n.id }); jump(ctx, project.id, n); }
    const note = n => ctx.open('topic', { settings: { id: `${project.id}/${n.id}` }, title: n.title, preview: true });
    const place = e => ({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }), setAttribute() {} });
    function more(e, n) {
      const aim = aimOf(n, ctx.modules), spot = place(e), { at, list, path } = locate(project.nodes, n.id), step = fn => () => { const id = fn(); if (writing) keep(id); else { projects.save(project.id, project.nodes, ctx.id); draw(); } };
      menuAt(e, [{ label: `打开${aim.type === 'topic' ? '笔记' : `“${aim.name}”`}`, icon: aim.icon, run: () => go(n) }, aim.type !== 'topic' && { label: '写这个标题的笔记', icon: 'edit', run: () => note(n) }, { label: '点它时打开…', icon: 'gear', run: () => pickAim(spot, n, ctx.modules, aimed => { n.go = aimed || undefined; projects.save(project.id, project.nodes, ctx.id); draw(); }) }, '-',
        ...(writing ? [{ label: '下面加一条', hint: '回车', icon: 'plus', run: step(() => edit.after(project.nodes, n.id)) }, { label: '加一条下级', run: step(() => { look[view()] = { ...look[view()], [n.id]: false }; const kid = heading(); n.kids.push(kid); return kid.id; }) }, { label: '变成上一条的下级', hint: 'Tab', disabled: !at, run: step(() => edit.indent(project.nodes, n.id)) }, { label: '升一级', hint: 'Shift Tab', disabled: !path.length, run: step(() => edit.outdent(project.nodes, n.id)) }, { label: '上移', hint: 'Alt ↑', disabled: !at, run: step(() => edit.move(project.nodes, n.id, -1)) }, { label: '下移', hint: 'Alt ↓', disabled: at === list.length - 1, run: step(() => edit.move(project.nodes, n.id, 1)) }, '-', { label: '删除', danger: true, run: () => drop(n) }]
          : [{ label: '全部展开', run: () => foldAll(false) }, { label: '全部收起', run: () => foldAll(true) }, '-', { label: '修改大纲', icon: 'edit', run: () => { write(true); focus(n.id); } }])].filter(Boolean));
    }

    // ---------- list ----------
    function rows() {
      const list = h('div.outline-list'), put = (nodes, depth) => { for (const n of nodes) { list.append(row(n, depth)); if (n.kids.length && !folded(n)) put(n.kids, depth + 1); } }; put(project.nodes, 0);
      if (writing) list.append(h('button.outline-add', { type: 'button', onclick: () => { const n = heading(); project.nodes.push(n); keep(n.id); } }, icon('plus', 13), '添加标题'));
      list.addEventListener('keydown', e => {
        const el = e.target.closest('.outline-title'), id = el?.closest('.outline-row').dataset.id; if (!id || writing) return; const all = [...list.querySelectorAll('.outline-title')], i = all.indexOf(el), n = of(id);
        if (e.key === 'ArrowDown') all[i + 1]?.focus(); else if (e.key === 'ArrowUp') all[i - 1]?.focus(); else if (e.key === 'ArrowRight' && n.kids.length && folded(n)) { fold(n, false); focus(id); } else if (e.key === 'ArrowLeft' && n.kids.length && !folded(n)) { fold(n, true); focus(id); } else if (e.key === 'ArrowLeft') focus(locate(project.nodes, id).path.at(-1)?.id); else return; e.preventDefault();
      });
      return list;
    }
    function row(n, depth) {
      const aim = aimOf(n, ctx.modules), shut = n.kids.length && folded(n), miss = lack(n), knob = n.kids.length ? h('button.outline-fold', { type: 'button', 'aria-expanded': String(!shut), 'aria-label': (shut ? '展开 ' : '收起 ') + n.title, tabIndex: -1, onclick: () => fold(n) }, icon('next', 12)) : h('i');
      const body = writing ? h('input.outline-title', { value: n.title, placeholder: '写标题', maxLength: 200, 'aria-label': '标题', spellcheck: 'false', oninput: e => { n.title = e.target.value; soon(); }, onkeydown: e => typed(e, n) }) : h('button.outline-title', { type: 'button', title: tip(n), 'aria-current': look.at === n.id ? 'true' : null, onclick: () => go(n) }, h('span', n.title || '没有标题'), n.text && h('em', n.text));
      return h('div.outline-row', { className: 'outline-row' + (depth ? '' : ' is-top') + (look.at === n.id && !writing ? ' is-at' : ''), style: { '--depth': depth }, data: { id: n.id }, oncontextmenu: e => more(e, n) }, knob, body, miss && !writing ? h('small', miss) : null,
        writing ? h('button.outline-aim', { type: 'button', className: 'outline-aim' + (aim.auto ? '' : ' is-set'), title: `点它时打开：${aim.name}${aim.auto ? '（按字面自动选的）' : ''}`, 'aria-label': '点它时打开哪个模块', onclick: e => pickAim(e.currentTarget, n, ctx.modules, aimed => { n.go = aimed || undefined; soon(); draw(); }) }, icon(aim.icon, 13)) : h('span.outline-aim', icon(aim.icon, 13)));
    }
    const focus = (id, end = true) => { const el = id && box.querySelector(`.outline-row[data-id="${CSS.escape(id)}"] .outline-title`); if (!el) return; el.focus(); if (end && el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); };

    // ---------- writing ----------
    const soon = () => { clearTimeout(timer); timer = setTimeout(store, 350); if (map && writing) drawMap(); };
    const store = () => { clearTimeout(timer); timer = 0; projects.save(project.id, project.nodes, ctx.id); }; ctx.on('leave', () => { if (timer) store(); });
    // After a change to the tree: show it, and go on writing in the heading it concerns.
    function keep(id) { store(); const up = locate(project.nodes, id)?.path || []; for (const p of up) look[view()] = { ...look[view()], [p.id]: false }; if (writing) for (const p of up) look.list = { ...look.list, [p.id]: false }; projects.setLook(project.id, look); draw(); focus(id); }
    function typed(e, n) {
      if (e.isComposing || e.keyCode === 229) return; const id = n.id, nodes = project.nodes, done = () => { e.preventDefault(); e.stopPropagation(); }, step = way => { const all = [...box.querySelectorAll('input.outline-title')], i = all.indexOf(e.target) + way; all[i]?.focus(); };
      if (e.key === 'Enter') { done(); keep(edit.after(nodes, id, !folded(n, 'list'))); } else if (e.key === 'Tab') { done(); keep(e.shiftKey ? edit.outdent(nodes, id) : edit.indent(nodes, id)); } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { done(); keep(edit.move(nodes, id, e.key === 'ArrowUp' ? -1 : 1)); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { done(); step(e.key === 'ArrowUp' ? -1 : 1); } else if (e.key === 'Backspace' && !n.title) { done(); drop(n); } else if (e.key === 'Escape') { done(); write(false); }
    }
    function drop(n) {
      const old = structuredClone(project.nodes), more = count(n.kids), next = edit.remove(project.nodes, n.id); if (!project.nodes.length) project.nodes.push(heading()); keep(next || project.nodes[0].id);
      if (more || n.text) toast(`已删除“${n.title || '没有标题'}”${more ? `和下面 ${more} 条` : ''}`, { stay: 9000, action: { label: '撤销', run: () => { project.nodes = old; store(); draw(); } } });
    }
    function write(on) { if (!project) return; if (!on && writing) { if (timer) store(); const clean = tidy(project.nodes); if (clean.length) { project.nodes = clean; projects.save(project.id, clean, ctx.id); } } writing = on; draw(); if (on && !box.contains(document.activeElement)) focus(look.at && of(look.at) ? look.at : project.nodes[0]?.id); }

    // ---------- projects ----------
    const change = id => { if (timer) store(); writing = false; ctx.save({ project: id }); load(); };
    async function create() {
      const title = h('input', { maxLength: 30, autofocus: true, placeholder: '例如：均线策略对比' }), text = h('textarea', { rows: 9, placeholder: '可以先空着，进去再写。\n也可以贴一份现成的提纲，缩进、“一、1.”编号或 Markdown 都认得。' });
      const ok = await modal('新建项目', close => [h('label.field', h('span', '名称'), title), h('label.field', h('span', '大纲'), text), h('p.note', '已经有思维导图？', h('button.link', { type: 'button', onclick: () => { close(null); choose(); } }, '从文件导入'))], { actions: [{ label: '取消', value: null }, { label: '建立', main: true, run() { if (title.value.trim()) return true; title.focus(); return undefined; } }] });
      if (!ok) return; let nodes; if (text.value.trim()) try { nodes = crown(fromText(text.value)).nodes; } catch {} change(projects.add(title.value.trim(), nodes)); if (!nodes) write(true);
    }
    const choose = () => h('input', { type: 'file', accept: FILES, onchange: async e => { try { const got = await projects.read(e.target.files[0]); change(got.id); toast(`“${got.name}”已导入，${got.n} 条标题${got.cut ? '。文件更大，只取了前面这些' : ''}`); } catch (error) { toast(error.message, { kind: 'bad' }); } } }).click();
    async function rename() { const input = h('input', { value: project.name, maxLength: 30, autofocus: true }), ok = await modal('重命名项目', h('label.field', h('span', '名称'), input), { actions: [{ label: '取消', value: null }, { label: '好', main: true, run: () => input.value.trim() || undefined }] }); if (ok) projects.rename(project.id, ok); }
    async function erase() { if (await modal(`删除“${project.name}”`, h('p.note', project.built ? '这是自带的大纲，以后还能从这个菜单里放回来，但改过的内容和笔记会丢掉。' : `里面的 ${count(project.nodes)} 条标题和笔记都会删掉，不能恢复。要留底可以先导出。`), { actions: [{ label: '取消', value: null }, { label: '删除', main: true }] })) projects.remove(project.id); }
    async function reset() { if (await modal('还原自带内容', h('p.note', `“${project.name}”会变回软件自带的样子，改过的标题和笔记会丢掉。`), { actions: [{ label: '取消', value: null }, { label: '还原', main: true }] })) projects.restore(project.id); }
    const projectMenu = () => [...projects.list().map(p => ({ label: p.name, checked: p.id === project?.id, run: () => change(p.id) })), '-', { label: '新建项目…', icon: 'plus', run: create }, { label: '导入思维导图…', icon: 'tree', note: 'XMind、FreeMind、MindManager、OPML、Markdown', run: choose }, ...projects.gone().map(p => ({ label: `放回“${p.name}”`, icon: 'undo', run: () => { projects.restore(p.id); change(p.id); } })),
      ...(project ? ['-', { label: '重命名…', run: rename }, { label: '导出 OPML', icon: 'download', note: '思维导图软件都能打开', run: () => download(project.name + '.opml', toOpml(project), 'text/x-opml') }, { label: '导出 Markdown', run: () => download(project.name + '.md', toMarkdown(project), 'text/markdown') }, '-', project.changed && { label: '还原自带内容…', icon: 'undo', run: reset }, { label: '删除项目…', danger: true, run: erase }] : [])].filter(Boolean);

    // ---------- putting it together ----------
    const drawMap = options => map.draw({ name: project.name, nodes: project.nodes, at: look.at, folded: n => folded(n, 'map') }, options);
    function draw({ hold } = {}) {
      const both = writing && !ctx.compact, how = writing ? 'list' : view(), top = box.querySelector('.outline-list')?.scrollTop || 0; ctx.retitle(project?.name || '大纲');
      swap.hidden = pen.hidden = !project; swap.hidden ||= writing; swap.replaceChildren(icon(how === 'map' ? 'list' : 'tree', 15)); swap.title = how === 'map' ? '看列表' : '看导图'; swap.setAttribute('aria-label', swap.title); pen.replaceChildren(icon(writing ? 'check' : 'edit', 15)); pen.title = writing ? '改好了（Esc）' : '修改大纲'; pen.setAttribute('aria-label', pen.title); pen.setAttribute('aria-pressed', String(writing));
      if (!project) { map?.destroy(); map = null; box.replaceChildren(h('div.empty', h('p', '还没有研究项目。'), h('button.btn.cta', { type: 'button', onclick: create }, '新建项目'), h('button.btn', { type: 'button', onclick: choose }, '导入思维导图'))); return; }
      if (how === 'map' || both) map ||= createMap({ pick: go, fold: n => { const was = folded(n, 'map'); look = { ...look, map: { ...look.map, [n.id]: !was } }; projects.setLook(project.id, look); drawMap({ hold: n.id }); }, menu: more, tip, note: lack }); else { map?.destroy(); map = null; }
      box.className = 'outline' + (both ? ' is-both' : ''); const parts = [how === 'list' && rows(), writing && h('p.outline-hint', '回车加一条，Tab 变成下级，Alt+↑↓ 移动，右键有更多'), map?.el].filter(Boolean);
      if (parts.length !== 1 || parts[0] !== box.firstChild || box.childNodes.length !== 1) box.replaceChildren(...parts); const list = box.querySelector('.outline-list'); if (list) list.scrollTop = top; if (map) drawMap({ hold });
    }
    function load() { project = projects.get(set.project); if (project) { look = projects.look(project.id); openings(); } map?.destroy(); map = null; draw(); }
    ctx.on('project', ({ id, from }) => { if (from === ctx.id || writing && id === project?.id) return; const was = project?.id; project = projects.get(set.project); if (project?.id !== was) return load(); if (project) { look = projects.look(project.id); openings(); } draw(); });
    ctx.on('strategies', () => draw());
    load();
    return {
      show(s) { if (s.project && s.project !== project?.id) change(s.project); }, menu: () => project ? [{ label: writing ? '改好了' : '修改大纲', icon: writing ? 'check' : 'edit', run: () => write(!writing) }, !writing && { label: '全部展开', run: () => foldAll(false) }, !writing && { label: '全部收起', run: () => foldAll(true) }].filter(Boolean) : [],
      destroy() { if (timer) store(); map?.destroy(); }
    };
  }
};
