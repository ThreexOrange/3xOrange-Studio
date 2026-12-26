// Research projects: an outline each. The one that comes with the studio can be changed like any
// other and put back. All of it lives in the saved state, so every window shows the same.
import { count, heading, locate, MOST, readFile } from './outline.js';
import { freshId, notice, store } from './state.js';
import { SAMPLE } from './sample-outline.js';

const BUILT = [SAMPLE], built = id => BUILT.find(p => p.id === id), kept = () => store.get('projects', []);
const say = (id, from) => notice.send('project', { id, from });

export const projects = {
  list() { const mine = kept(), gone = store.get('projects:gone', []); return [...BUILT.filter(b => !gone.includes(b.id) && !mine.some(k => k.id === b.id)).map(({ id, name }) => ({ id, name })), ...mine]; },
  // The project asked for, or the first one when it is gone.
  get(id) { const all = projects.list(), p = all.find(x => x.id === id) || all[0]; if (!p) return null; const own = store.get('project:' + p.id), first = built(p.id); return { ...p, nodes: own || structuredClone(first?.nodes || []), built: !!first, changed: !!first && (!!own || p.name !== first.name) }; },
  save(id, nodes, from) { store.set('project:' + id, nodes); say(id, from); },
  patch(id, node, patch, from) { const p = projects.get(id), hit = p?.id === id && locate(p.nodes, node); if (!hit) return false; for (const [k, v] of Object.entries(patch)) if (v === undefined || v === null || v === '') delete hit.node[k]; else hit.node[k] = v; projects.save(id, p.nodes, from); return true; },
  add(name, nodes = [heading()]) { const id = freshId('p'); store.set('project:' + id, nodes); store.set('projects', [...kept(), { id, name }]); say(id); return id; },
  rename(id, name) { store.set('projects', kept().some(x => x.id === id) ? kept().map(x => x.id === id ? { ...x, name } : x) : [...kept(), { id, name }]); say(id); },
  remove(id) { store.set('projects', kept().filter(x => x.id !== id)); store.set('project:' + id, null); store.set('outline:' + id, null); if (built(id)) store.set('projects:gone', [...store.get('projects:gone', []), id]); say(id); },
  restore(id) { store.set('projects', kept().filter(x => x.id !== id)); store.set('projects:gone', store.get('projects:gone', []).filter(x => x !== id)); store.set('project:' + id, null); say(id); },
  gone: () => BUILT.filter(b => store.get('projects:gone', []).includes(b.id)),
  async read(file) { const { name, nodes } = await readFile(file.name, await file.arrayBuffer()), n = count(nodes); return { id: projects.add(name, nodes), name, n, cut: n >= MOST }; },
  // What is folded and where somebody last clicked is not part of the outline, nor of a layout.
  look: id => ({ list: {}, map: {}, at: null, ...store.get('outline:' + id) }),
  setLook(id, patch) { store.set('outline:' + id, { ...projects.look(id), ...patch }); }
};
export const FILES = '.xmind,.mmap,.mm,.opml,.md,.markdown,.txt,.json,.km,.mup,.pos,.xml';
