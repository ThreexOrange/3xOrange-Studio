import { h, icon } from '/app/ui.js';
import { locate } from '/app/outline.js';
import { projects } from '/app/projects.js';
import { aimOf, jump, pickAim } from '/app/aims.js';

export default {
  title: '标题笔记', group: '研究', order: 2, hidden: true, icon: 'edit', desc: '大纲里一个标题的笔记，和点它时打开哪个模块',
  min: { w: 200, h: 130 }, want: { w: 320, h: 280 }, body: 'fixed', defaults: { id: '' },
  mount(ctx) {
    const area = h('textarea.topic-text', { 'aria-label': '笔记', placeholder: '写下问题、证据和还不知道的地方。', maxLength: 8000 }), path = h('p.topic-path'), kids = h('div.topic-kids'), foot = h('div.topic-foot'); let timer = 0;
    const [project, id] = [() => ctx.settings.id.split('/')[0], () => ctx.settings.id.split('/')[1]];
    const store = () => { clearTimeout(timer); timer = 0; projects.patch(project(), id(), { text: area.value.trim() }, ctx.id); };
    area.oninput = () => { clearTimeout(timer); timer = setTimeout(store, 400); }; ctx.on('leave', () => { if (timer) store(); });
    const go = n => h('button.link', { type: 'button', onclick: () => jump(ctx, project(), n) }, n.title);
    function draw({ keep = false } = {}) {
      const p = projects.get(project()), hit = p?.id === project() && locate(p.nodes, id());
      if (!hit) { ctx.host.replaceChildren(h('div.empty', h('p', '这个标题已经不在大纲里了。'))); return; }
      const { node } = hit, aim = aimOf(node, ctx.modules); ctx.retitle(node.title); if (!keep) area.value = node.text || '';
      path.replaceChildren(p.name, ...hit.path.flatMap(n => [' › ', go(n)]));
      kids.replaceChildren(...node.kids.map(n => h('button', { type: 'button', title: n.text, onclick: () => jump(ctx, project(), n) }, icon(aimOf(n, ctx.modules).icon, 13), n.title))); kids.hidden = !node.kids.length;
      foot.replaceChildren('点这个标题时打开 ', h('button.pick', { type: 'button', onclick: e => pickAim(e.currentTarget, node, ctx.modules, aimed => projects.patch(project(), id(), { go: aimed })) }, icon(aim.icon, 13), h('span', aim.name), icon('down', 11)));
      if (!area.isConnected) ctx.host.replaceChildren(h('div.topic', path, area, kids, foot));
    }
    draw(); ctx.on('project', ({ id: which, from }) => { if (which === project() && from !== ctx.id) draw({ keep: document.activeElement === area }); });
    return { show(s) { if (s.id && s.id !== ctx.settings.id) { if (timer) store(); ctx.save({ id: s.id }); draw(); } }, destroy() { if (timer) store(); } };
  }
};
