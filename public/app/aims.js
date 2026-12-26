// Where a heading leads. An outline is free text, so every heading gets somewhere: to the module it
// was given, else to the strategy or module its words name, else to a note of its own.
import { h, icon, popup } from './ui.js';
import { studio } from './state.js';

const GROUPS = ['研究', '行情', '策略', '检验', '记录'], rank = g => { const i = GROUPS.indexOf(g); return i < 0 ? 99 : i; };
export const grouped = defs => [...Map.groupBy(defs.filter(d => !d.hidden), d => d.group)].sort(([a], [b]) => rank(a) - rank(b));

const named = (title, s) => new RegExp(`(^|[^A-Za-z0-9])${s.id}(?![A-Za-z0-9])`).test(title) || s.name.length > 3 && title.includes(s.name);
function guess(node, defs) {
  const own = studio.dataset.strategies.find(s => named(node.title, s)); if (own) return { type: 'strategy', settings: { id: own.id } };
  let type = 'topic', size = 0;
  for (const d of defs) { const found = d.words?.exec(node.title)?.[0].length || 0; if (found > size) { size = found; type = d.id; } }
  return { type };
}
export function aimOf(node, defs) {
  const def = type => defs.find(d => d.id === type), given = node.go && def(node.go.type) ? node.go : null, aim = given || guess(node, defs), d = def(aim.type), s = aim.type === 'strategy' && studio.dataset.strategies.find(x => x.id === aim.settings?.id);
  return { ...aim, auto: !given, icon: d?.icon || 'edit', name: s ? `${s.id} ${s.name}` : aim.type === 'topic' ? '笔记' : d?.title || '笔记' };
}
export function jump(ctx, project, node) {
  const aim = aimOf(node, ctx.modules), note = aim.type === 'topic';
  return ctx.open(aim.type, { settings: note ? { id: `${project}/${node.id}` } : aim.settings, title: note ? node.title : aim.type === 'strategy' ? aim.name : undefined, preview: true });
}
// Lets somebody say what a heading opens. `onPick` gets a `go`, or null for "find it from the words".
export function pickAim(anchor, node, defs, onPick) {
  const now = aimOf(node, defs), auto = aimOf({ ...node, go: null }, defs), strategies = studio.dataset.strategies.filter(s => s.state !== 'other');
  const item = (label, ico, on, go, title) => h('button.library-item', { type: 'button', title, 'aria-pressed': String(on), onclick: () => { p.close(); onPick(go); } }, icon(ico || 'layout', 16), h('span', label));
  const p = popup(anchor, h('div.library.is-pick', h('p', `点“${node.title || '这个标题'}”时打开`), h('div.library-grid', item(`自动（${auto.name}）`, 'wave', now.auto, null, '按标题里的字决定'), item('只记笔记', 'edit', !now.auto && now.type === 'topic', { type: 'topic' })),
    grouped(defs).map(([g, list]) => [h('h3', g), h('div.library-grid', list.filter(d => d.id !== 'outline').map(d => item(d.title, d.icon, !now.auto && now.type === d.id && !now.settings?.id, { type: d.id }, d.desc)), g === '策略' && strategies.map(s => item(`${s.id} ${s.name}`, 'star', !now.auto && now.settings?.id === s.id, { type: 'strategy', settings: { id: s.id } }, s.idea)))])), { width: 400 });
  p.place(); return p;
}
