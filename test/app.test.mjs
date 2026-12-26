// The parts of the page that decide what is kept and where a click leads. They need no browser,
// only the four things of one that state.js touches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../server/index.mjs';
import { FAMILIES } from '../core/signals.mjs';
import { calendar } from './helpers.mjs';

const sent = [], leaving = [];
Object.assign(globalThis, { location: { origin: 'http://studio.test' }, addEventListener: (name, fn) => { if (name === 'pagehide') leaving.push(fn); }, BroadcastChannel: class { postMessage() {} }, fetch: async (url, { body } = {}) => { sent.push(JSON.parse(body)); return { ok: true, json: async () => ({}) }; } });
const { beforeLeaving, clock, freshId, links, store, studio, useDataset } = await import('../public/app/state.js'), { layouts } = await import('../public/app/layouts.js'), { projects } = await import('../public/app/projects.js'), { SAMPLE } = await import('../public/app/sample-outline.js'), { BUILT } = await import('../public/app/presets.js'), { ids } = await import('../public/app/layout.js'), { walk } = await import('../public/app/outline.js');

const dataset = { id: 'demo', dates: calendar(300, '2023-01-02'), limit: 280, symbols: ['AAA', 'BBB'].map(id => ({ id, name: id })), strategies: FAMILIES.map(({ id, name }) => ({ id, name, state: 'ready' })) }, folders = readdirSync(join(ROOT, 'public/modules'));
const begin = (saved = {}, datasets = [{ id: 'demo' }]) => { store.load(saved); useDataset({ dataset, datasets }, { announce: false }); sent.length = 0; };
const moved = space => ({ ...structuredClone(space), modules: { ...space.modules, 'notes-1': { type: 'notes', channel: 'A', settings: {} } }, tree: { dir: 'row', kids: [space.tree, { id: 'notes-1' }], size: [0.8, 0.2] } });

test('a layout is only changed by saving it, and what is on screen is kept in between', () => {
  begin(); layouts.open('main'); assert.equal(layouts.name, '默认布局'); assert.equal(layouts.dirty, false);
  const first = layouts.space; layouts.touch(moved(first)); assert.equal(layouts.dirty, true); assert.equal(Object.keys(layouts.saved('main').modules).length, Object.keys(first.modules).length);
  assert.ok(layouts.open('main').modules['notes-1'], 'the draft comes back after closing'); layouts.save(); assert.equal(layouts.dirty, false); assert.ok(layouts.saved('main').modules['notes-1']);
  layouts.touch(first); assert.equal(layouts.dirty, true); assert.ok(layouts.open('main', { saved: true }).modules['notes-1'], 'back to the saved one'); assert.equal(layouts.dirty, false);
});

test('saving under a new name leaves the old layout as it was', () => {
  begin(); layouts.open('main'); layouts.touch(moved(layouts.space)); const id = layouts.saveAs('我的盘面'); assert.equal(layouts.id, id); assert.equal(layouts.name, '我的盘面'); assert.equal(layouts.dirty, false);
  assert.equal(layouts.saved('main').modules['notes-1'], undefined); layouts.open('main'); assert.equal(layouts.dirty, false, 'the draft went into the new one');
  layouts.open(id); layouts.rename('盘面'); assert.deepEqual(layouts.list().map(x => x.name), ['默认布局', '盘面']); layouts.remove(id); layouts.remove('main'); assert.deepEqual(layouts.list(), []); assert.ok(layouts.open('main').tree, 'there is always something to show');
});

test('settings of the cards belong to the layout they were saved with', () => {
  begin(); layouts.open('main'); store.set('mod:chart-1:interval', '1w'); assert.equal(layouts.dirty, false, 'never saved, nothing to compare with'); layouts.save(); store.set('mod:chart-1:interval', '1d'); assert.equal(layouts.dirty, true);
  layouts.open('main', { saved: true }); assert.equal(store.get('mod:chart-1:interval'), '1w');
});

test('a layout file brings in plain cards only, under a name that is still free', () => {
  begin(); layouts.open('main'); const text = layouts.file(), id = layouts.read(text); assert.equal(layouts.list().find(x => x.id === id).name, '默认布局 2'); assert.deepEqual(Object.keys(layouts.saved(id).modules).sort(), Object.keys(layouts.space.modules).sort());
  const bad = JSON.parse(text); Object.assign(bad.space.modules, { 'x y': { type: 'chart' }, z1: { type: 7 }, z2: { type: 'notes', channel: 'Q', settings: 5, title: 'x'.repeat(99), evil: 1 } }); bad.space.prefs = { 'mod:z2:a': 1, 'versions:demo:E02': [], state: 1 };
  const got = layouts.saved(layouts.read(JSON.stringify(bad))); assert.equal(got.modules['x y'], undefined); assert.equal(got.modules.z1, undefined); assert.deepEqual(got.modules.z2, { type: 'notes', channel: null, settings: {}, title: 'x'.repeat(40) }); assert.deepEqual(got.prefs, { 'mod:z2:a': 1 });
  for (const other of ['{}', '{"app":"3xorange-studio"}', 'x']) assert.throws(() => layouts.read(other));
});

test('the layouts that come along use modules that exist', () => {
  for (const b of BUILT) { assert.deepEqual(ids(b.tree).sort(), Object.keys(b.modules).sort()); for (const m of Object.values(b.modules)) assert.ok(folders.includes(m.type), m.type); }
});

test('nothing typed or moved in the last moment is lost when the window goes', async () => {
  await store.flush(); begin(); store.set('a', 1); store.set('b', 2); assert.equal(sent.length, 0, 'changes are gathered for a moment'); const off = beforeLeaving(() => store.set('late', 'text')); beforeLeaving(() => { throw new Error('one bad card'); })
  const { error } = console; console.error = () => {}; await store.flush(); assert.deepEqual(sent.map(x => x.key).sort(), ['a', 'b', 'late']); sent.length = 0; store.set('c', 3); for (const fn of leaving) fn(); console.error = error; assert.deepEqual(sent.map(x => x.key).sort(), ['c', 'late']); off();
  const names = Array.from({ length: 50 }, () => freshId('l')); assert.equal(new Set(names).size, 50); assert.ok(names.every(x => /^[\w:.\-/]{1,120}$/.test(x)));
});

test('replay steps by day, week or month and stops at the last day that may be seen', () => {
  begin(); assert.equal(clock.day, 280); assert.ok(clock.latest); clock.set(100); assert.equal(store.get('clock:demo'), dataset.dates[100]);
  const day = () => new Date(clock.date + 'T00:00:00Z').getUTCDay(); clock.unit = '1w'; clock.step(1); assert.equal(day(), 5); const week = clock.day; clock.step(1); assert.equal(clock.day, week + 5); clock.step(-1); assert.equal(clock.day, week);
  clock.unit = '1M'; clock.step(1); assert.notEqual(dataset.dates[clock.day].slice(0, 7), dataset.dates[clock.day + 1].slice(0, 7)); clock.unit = '1d'; clock.step(1); clock.set(9999); assert.equal(clock.day, 280); assert.equal(store.get('clock:demo'), undefined, 'on the last day there is nothing to remember'); clock.set(-5); assert.equal(clock.day, 0); clock.leave(); assert.ok(clock.latest);
});

test('looking around on a page of its own leaves the board alone', () => {
  begin(); links.set('A', 'symbol', 'BBB'); links.enter('A', { strategy: 'E03' }); assert.equal(links.get('P', 'symbol'), 'BBB'); links.set('P', 'symbol', 'AAA'); assert.equal(links.get('A', 'symbol'), 'BBB'); assert.notEqual(links.get('A', 'strategy'), 'E03'); assert.equal(store.get('links:demo').P, undefined);
});

test('every heading of the outline that comes along leads somewhere that exists', () => {
  const seen = new Set(), strategies = FAMILIES.map(f => f.id); let n = 0;
  walk(SAMPLE.nodes, node => { assert.ok(node.title && !seen.has(node.id), node.title); seen.add(node.id); if (!node.go) return; n++; assert.ok(folders.includes(node.go.type), `${node.title} → ${node.go.type}`); if (node.go.type === 'strategy') assert.ok(strategies.includes(node.go.settings.id), node.title); });
  assert.ok(n > 10 && n === seen.size, `${n} of ${seen.size} headings lead somewhere`);
});

test('a project can be made, renamed and removed, and the one that came along can be put back', () => {
  begin(); const id = projects.add('量子计算'); assert.deepEqual(projects.list().map(p => p.name), [SAMPLE.name, '量子计算']); assert.equal(projects.get(id).nodes.length, 1); projects.rename(id, '量子'); assert.equal(projects.get(id).name, '量子');
  const node = projects.get(SAMPLE.id).nodes[0]; assert.ok(projects.patch(SAMPLE.id, node.id, { title: '改过' })); assert.equal(projects.get(SAMPLE.id).changed, true); assert.notEqual(SAMPLE.nodes[0].title, '改过', 'the original stays whole'); projects.restore(SAMPLE.id); assert.equal(projects.get(SAMPLE.id).nodes[0].title, node.title);
  projects.remove(SAMPLE.id); assert.deepEqual(projects.list().map(p => p.name), ['量子']); assert.equal(projects.gone().length, 1); projects.remove(id); assert.equal(projects.get(), null); projects.restore(SAMPLE.id); assert.equal(projects.list().length, 1);
});

test('every module says what it is, in the place the library looks for it', () => {
  const groups = ['研究', '行情', '策略', '检验', '记录'];
  for (const name of folders) { const text = readFileSync(join(ROOT, 'public/modules', name, 'index.js'), 'utf8'); assert.match(text, /export default \{/, name); assert.match(text, /title: '[^']+'/, name); assert.match(text, /desc: '[^']+'/, name); assert.ok(groups.includes(/group: '([^']+)'/.exec(text)?.[1]), name); assert.match(text, /mount\(ctx/, name); assert.ok(existsSync(join(ROOT, 'public/modules', name, 'index.js'))); }
});
