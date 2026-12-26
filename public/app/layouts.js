// Saved layouts, the way TradingView handles them: a name, a save button and a list to open from.
// What is on screen is always kept as a draft, so closing the window loses nothing; the saved
// version only changes when somebody saves it (or when saving by itself is switched on).
import { events, freshId, links, store, studio } from './state.js';
import { BUILT, EMPTY, build } from './presets.js';

const bus = events(), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Shares of a split carry rounding noise; three digits decide whether something was moved.
const shape = tree => !tree ? null : tree.id ? tree.id : [tree.dir, tree.kids.map(shape), tree.size.map(s => Math.round(s * 1000))];
const core = s => s && { tree: shape(s.tree), modules: Object.fromEntries(Object.entries(s.modules).sort(([a], [b]) => a < b ? -1 : 1).map(([id, { preview, ...m }]) => [id, m])), prefs: s.prefs };
const prefsOf = space => Object.fromEntries(Object.keys(space.modules).flatMap(id => store.keys(`mod:${id}:`)).sort().map(key => [key, store.get(key)]));
const offered = () => BUILT.filter(b => !b.dataset || studio.datasets.some(d => d.id === b.dataset));

export const layouts = {
  id: null, space: null,
  list() { const kept = store.get('layouts', []), gone = new Set(store.get('layouts:gone', [])); return [...offered().filter(b => !gone.has(b.id) && !kept.some(k => k.id === b.id)).map(({ id, name }) => ({ id, name })), ...kept]; },
  get name() { return layouts.list().find(x => x.id === layouts.id)?.name || '未命名'; },
  saved: id => store.get('layout:' + id) || (BUILT.some(b => b.id === id) ? build(BUILT.find(b => b.id === id)) : null),
  get dirty() { const kept = layouts.saved(layouts.id); return !!layouts.space && !same(core({ ...layouts.space, prefs: kept?.prefs && prefsOf(layouts.space) }), core(kept)); },
  get auto() { return store.get('layouts:auto', false); },
  set auto(on) { store.set('layouts:auto', on); if (on) layouts.save(); bus.emit('change'); },
  // Opens the draft when there is one, so work goes on where it stopped.
  open(id, { saved = false } = {}) {
    const all = layouts.list(), pick = all.find(x => x.id === id) || all[0]; if (!pick) { const id = layouts.add('我的布局', build(EMPTY)); return layouts.open(id); }
    const draft = !saved && store.get('draft:' + pick.id), space = draft || layouts.saved(pick.id) || build(EMPTY);
    if (!draft) { for (const [key, value] of Object.entries(space.prefs || {})) store.set(key, value); store.set('draft:' + pick.id, null); }
    layouts.id = pick.id; store.set('layout', pick.id);
    return layouts.space = { tree: space.tree, modules: space.modules, dataset: space.dataset, links: draft ? undefined : space.links };
  },
  touch(space) { layouts.space = space; store.set('draft:' + layouts.id, { tree: space.tree, modules: space.modules, dataset: studio.dataset.id }); if (layouts.auto) layouts.save(); else bus.emit('change'); },
  write(id, name) { const s = layouts.space; store.set('layout:' + id, structuredClone({ tree: s.tree, modules: s.modules, dataset: studio.dataset.id, prefs: prefsOf(s), links: Object.fromEntries(['A', 'B', 'C', 'D'].map(c => [c, { symbol: links.get(c, 'symbol'), strategy: links.get(c, 'strategy'), pins: links.get(c, 'pins'), indicators: links.get(c, 'indicators') }])) })); store.set('layouts', [...store.get('layouts', []).filter(x => x.id !== id), { id, name, at: new Date().toISOString() }]); },
  save() { layouts.write(layouts.id, layouts.name); store.set('draft:' + layouts.id, null); bus.emit('change'); },
  saveAs(name) { const id = freshId('l'); layouts.write(id, name); store.set('draft:' + layouts.id, null); layouts.id = id; store.set('layout', id); bus.emit('change'); return id; },
  add(name, space) { const id = freshId('l'); store.set('layout:' + id, space); store.set('layouts', [...store.get('layouts', []), { id, name, at: new Date().toISOString() }]); return id; },
  rename(name) { const kept = store.get('layouts', []); if (kept.some(x => x.id === layouts.id)) store.set('layouts', kept.map(x => x.id === layouts.id ? { ...x, name } : x)); else layouts.write(layouts.id, name); bus.emit('change'); },
  remove(id) { store.set('layouts', store.get('layouts', []).filter(x => x.id !== id)); store.set('layout:' + id, null); store.set('draft:' + id, null); if (BUILT.some(b => b.id === id)) store.set('layouts:gone', [...store.get('layouts:gone', []), id]); bus.emit('change'); },
  count: id => Object.keys((store.get('draft:' + id) || layouts.saved(id))?.modules || {}).length,
  on: fn => bus.on('change', fn),
  file: () => JSON.stringify({ app: '3xorange-studio', version: studio.version, name: layouts.name, space: { tree: layouts.space.tree, modules: layouts.space.modules, prefs: prefsOf(layouts.space) } }, null, 1),
  // A layout file is outside data: only plain cards with known shapes get in.
  read(text) {
    const { app, name, space } = JSON.parse(text); if (app !== '3xorange-studio' || !space?.modules || !space.tree) throw new Error('not a layout');
    const modules = Object.fromEntries(Object.entries(space.modules).slice(0, 40).filter(([id, m]) => /^[\w-]{1,60}$/.test(id) && typeof m?.type === 'string').map(([id, m]) => [id, { type: m.type.slice(0, 40), channel: ['A', 'B', 'C', 'D'].includes(m.channel) ? m.channel : null, settings: m.settings && typeof m.settings === 'object' ? m.settings : {}, ...(typeof m.title === 'string' && { title: m.title.slice(0, 40) }) }]));
    const prefs = Object.fromEntries(Object.entries(space.prefs || {}).filter(([key]) => Object.keys(modules).some(id => key.startsWith(`mod:${id}:`))).slice(0, 400));
    const taken = new Set(layouts.list().map(x => x.name)), plain = String(name || '导入的布局').slice(0, 18); let own = plain; for (let n = 2; taken.has(own); n++) own = `${plain} ${n}`;
    return layouts.add(own, { tree: space.tree, modules, prefs });
  }
};
