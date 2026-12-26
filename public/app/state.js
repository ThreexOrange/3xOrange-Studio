// Everything the page shares: the local service, saved interface state, the research date
// and the link channels. Two windows of the same studio stay in step over a BroadcastChannel.
async function request(method, path, params, body) {
  const url = new URL('/api/' + path, location.origin);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null) url.searchParams.set(k, v);
  let response;
  try { response = await fetch(url, method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify(body ?? {}) }); }
  catch { throw new Error('本地服务没有响应，请确认它还在运行'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || '请求失败'), { status: response.status });
  return data;
}
export const api = { get: (path, params) => request('GET', path, params), post: (path, body) => request('POST', path, null, body) };

// Names for saved things: the time, and never the same one twice.
let last = 0;
export const freshId = letter => letter + (last = Math.max(Date.now(), last + 1)).toString(36);

export function events() {
  const map = new Map();
  return {
    on(name, fn) { if (!map.has(name)) map.set(name, new Set()); map.get(name).add(fn); return () => map.get(name)?.delete(fn); },
    emit(name, ...args) { for (const fn of [...(map.get(name) || [])]) try { fn(...args); } catch (error) { console.error(error); } }
  };
}

const wire = new BroadcastChannel('3xorange-studio'), bus = events();
wire.onmessage = ({ data }) => bus.emit(data.type, data);
const tell = message => wire.postMessage(message);

// ---------- saved state ----------
let saved = {}; const waiting = new Map(), pending = new Set();
// Text being typed and cards being moved wait a moment before they are saved; when the window goes there is no moment left.
export const beforeLeaving = fn => { pending.add(fn); return () => pending.delete(fn); };
const settle = () => { for (const fn of [...pending]) try { fn(); } catch (error) { console.error(error); } };
export const store = {
  load(state) { saved = state || {}; },
  get: (key, fallback) => saved[key] === undefined || saved[key] === null ? fallback : structuredClone(saved[key]),
  set(key, value) {
    saved[key] = value; clearTimeout(waiting.get(key)); tell({ type: 'kv', key, value });
    waiting.set(key, setTimeout(() => store.push(key), 300));
  },
  push(key) { clearTimeout(waiting.get(key)); if (waiting.delete(key)) return api.post('state', { key, value: saved[key] ?? null }).catch(error => bus.emit('trouble', error)); },
  flush: () => { settle(); return Promise.all([...waiting.keys()].map(store.push)); },
  keys: prefix => Object.keys(saved).filter(k => k.startsWith(prefix) && saved[k] !== null && saved[k] !== undefined),
  // Values another window has just changed, by the start of their key.
  on: (prefix, fn) => bus.on('kv', m => m.key.startsWith(prefix) && fn(m.key.slice(prefix.length), m.value)),
  // The shape the ported chart code expects from localStorage.
  area: (prefix, fallback) => ({ getItem: key => saved[prefix + key] ?? (fallback ? saved[fallback + key] : undefined) ?? null, setItem(key, value) { store.set(prefix + key, value); if (fallback) saved[fallback + key] = value, store.set(fallback + key, value); } })
};
bus.on('kv', ({ key, value }) => { saved[key] = value; });
addEventListener('pagehide', () => { settle(); for (const key of waiting.keys()) fetch('/api/state', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify({ key, value: saved[key] ?? null }) }).catch(() => {}); });
export const onTrouble = fn => bus.on('trouble', fn);
// Small announcements between modules and windows, e.g. "the journal has a new line".
export const notice = { send(name, data) { bus.emit('notice', { name, data }); tell({ type: 'notice', name, data }); }, on: (name, fn) => bus.on('notice', m => m.name === name && fn(m.data)) };

// ---------- data set and research date ----------
export const studio = { dataset: null, datasets: [], overlays: [], modules: [], version: '' };
const local = events();
export function useDataset({ dataset, datasets }, { announce = true } = {}) {
  const same = studio.dataset?.id === dataset.id;
  studio.dataset = dataset; studio.datasets = datasets;
  studio.byId = new Map(dataset.symbols.map(s => [s.id, s]));
  clock.stop(); clock.adopt(); links.adopt();
  if (announce) { local.emit('dataset', { same }); tell({ type: 'dataset' }); }
}
export const onDataset = fn => local.on('dataset', fn);
export const onRemoteDataset = fn => bus.on('dataset', fn);

// The date everything on screen is seen from. On the last day it is simply "now"; anything
// earlier is a replay, and every module goes back with it.
const STEP = { '1w': 7, '1M': 31 };
export const clock = {
  day: 0, speed: 4, unit: '1d', playing: null, picking: false, hidden: false,
  get dates() { return studio.dataset.dates; }, get limit() { return studio.dataset.limit; }, get date() { return studio.dataset.dates[clock.day]; }, get latest() { return clock.day === clock.limit; },
  adopt() { const want = store.get('clock:' + studio.dataset.id), i = want ? clock.find(want) : clock.limit; clock.day = Math.min(i, clock.limit); clock.hidden = false; },
  find(date) { const d = studio.dataset.dates; let lo = 0, hi = d.length - 1; while (lo < hi) { const mid = lo + hi + 1 >> 1; if (d[mid] <= date) lo = mid; else hi = mid - 1; } return lo; },
  set(day, { remote = false } = {}) {
    const next = Math.max(0, Math.min(clock.limit, Math.round(day)));
    if (next === clock.day) return;
    clock.day = next; local.emit('clock', next);
    if (!remote) { store.set('clock:' + studio.dataset.id, next === clock.limit ? null : clock.date); tell({ type: 'clock', dataset: studio.dataset.id, day: next }); }
  },
  // One step is one bar of the chart: a day, or up to the end of the next week or month.
  step(n) {
    if (clock.unit === '1d' || !STEP[clock.unit]) return clock.set(clock.day + n);
    const key = i => { const t = Date.parse(clock.dates[i]) / 864e5; return clock.unit === '1w' ? Math.floor((t + 3) / 7) : clock.dates[i].slice(0, 7); }, last = i => { while (i < clock.limit && key(i + 1) === key(i)) i++; return i; };
    let i = clock.day;
    if (n > 0) i = last(i) > i ? last(i) : last(Math.min(clock.limit, i + 1)); else { while (i > 0 && key(i) === key(clock.day)) i--; }
    clock.set(i);
  },
  play(speed = clock.speed) {
    clock.stop(); clock.speed = speed;
    if (clock.latest) return;
    clock.playing = setInterval(() => { if (clock.latest) clock.stop(); else clock.step(1); }, 1000 / speed); local.emit('play', true);
  },
  stop() { if (!clock.playing) return; clearInterval(clock.playing); clock.playing = null; local.emit('play', false); },
  leave() { clock.stop(); clock.hidden = false; clock.set(clock.limit); local.emit('play', false); },
  on: fn => local.on('clock', fn), onPlay: fn => local.on('play', fn), said: () => local.emit('play', !!clock.playing)
};
bus.on('clock', m => { if (m.dataset === studio.dataset?.id) clock.set(m.day, { remote: true }); });

// ---------- link channels ----------
// Modules on the same channel share the stock, the strategy and the place being looked at.
// The page of a single module has a channel of its own, so looking around there leaves the board alone.
export const CHANNELS = [{ id: 'A', name: '橙', color: 'var(--accent)' }, { id: 'B', name: '蓝', color: 'var(--viz-1)' }, { id: 'C', name: '绿', color: 'var(--viz-3)' }, { id: 'D', name: '紫', color: 'var(--viz-7)' }];
export const links = {
  data: {},
  adopt() {
    const id = studio.dataset.id, kept = store.get('links:' + id, {}), first = studio.dataset.symbols[0]?.id;
    const all = studio.dataset.strategies, able = all.filter(x => x.state === 'ready' || x.state === 'locked'), start = (able.find(x => x.id === studio.dataset.first) || able[0])?.id ?? null, has = x => all.some(y => y.id === x);
    links.data = { P: {} };
    for (const c of CHANNELS) { const x = kept[c.id] || {}; links.data[c.id] = { ...x, symbol: studio.byId.has(String(x.symbol).split('/')[0]) ? x.symbol : first, strategy: x.strategy === null || has(x.strategy) ? x.strategy : start, pins: (x.pins || []).filter(has), indicators: (x.indicators || []).filter(id => studio.dataset.scripts?.some(s => s.id === id)) }; }
  },
  get: (channel, key) => links.data[channel]?.[key],
  set(channel, key, value, { remote = false } = {}) {
    if (!links.data[channel] || JSON.stringify(links.data[channel][key]) === JSON.stringify(value)) return;
    links.data[channel][key] = value; local.emit('link', channel, key, value);
    if (remote || channel === 'P') return;
    const keep = Object.fromEntries(CHANNELS.map(({ id: c }) => [c, { symbol: links.data[c].symbol, strategy: links.data[c].strategy, pins: links.data[c].pins, indicators: links.data[c].indicators }]));
    store.set('links:' + studio.dataset.id, keep); tell({ type: 'link', dataset: studio.dataset.id, channel, key, value });
  },
  // A page starts from what the board was showing.
  enter(from, more = {}) { links.data.P = { ...structuredClone(links.data[from] || links.data.A), focus: undefined, ...more }; },
  on: fn => local.on('link', fn)
};
bus.on('link', m => { if (m.dataset === studio.dataset?.id) links.set(m.channel, m.key, m.value, { remote: true }); });

export const find = text => {
  const q = text.trim().toUpperCase(), all = studio.dataset.symbols;
  if (!q) return [];
  if (q.includes('/')) { const [a, b] = q.split('/').map(x => x.trim()), left = studio.byId.get(a) || find(a)[0], rights = b ? find(b) : []; return left ? rights.slice(0, 12).map(r => ({ id: `${left.id}/${r.id}`, name: `${left.name} ÷ ${r.name}` })) : []; }
  const score = x => x.id === q ? 0 : x.id.startsWith(q) ? 1 : x.name.toUpperCase().includes(q) ? 2 : x.sector?.toUpperCase().includes(q) ? 3 : x.id.includes(q) ? 4 : 9;
  return all.map(x => [score(x), x]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0]).slice(0, 14).map(([, x]) => x);
};
export const strategyOf = id => studio.dataset.strategies.find(x => x.id === id);
export const nameOf = id => String(id || '').split('/').map(x => studio.byId.get(x)?.name || x).join(' ÷ ');

// ---------- news from the service ----------
// Long computations and new blind-test days announce themselves; nobody has to ask again and again.
export const news = { on: (name, fn) => local.on('news:' + name, fn), listen() { const source = new EventSource('/api/events'); source.onmessage = e => { const { name, data } = JSON.parse(e.data); local.emit('news:' + name, data); }; } };
