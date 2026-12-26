// What the documents say has to be true of the program: files that are linked, modules that are
// listed, and every name a module author is told to use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from '../server/index.mjs';
import { serve } from './helpers.mjs';

const text = path => readFileSync(join(ROOT, path), 'utf8'), DOCS = ['README.md', 'docs/MODULES.md', 'private/README.md'], modules = text('docs/MODULES.md');
// The names in the first column of the table under a heading.
const named = (from, table = 0) => { const part = modules.slice(modules.indexOf(from)), blocks = part.split(/\n\n/).filter(b => b.startsWith('|')); return blocks[table].split('\n').slice(2).flatMap(row => [...row.split('|')[1].matchAll(/`([^`]+)`/g)].map(m => m[1])); };

test('links in the documents lead to files that are there', () => {
  for (const doc of DOCS) for (const [, to] of text(doc).matchAll(/\]\(([^)\s]+)\)/g)) if (!/^https?:/.test(to)) assert.ok(existsSync(join(ROOT, dirname(doc), decodeURIComponent(to))), `${doc} → ${to}`);
});

test('the read-me lists every module there is, under its own name', () => {
  const list = text('README.md').split('## 模块')[1].split('## ')[0];
  for (const name of readdirSync(join(ROOT, 'public/modules'))) { const code = text(`public/modules/${name}/index.js`).split('export default {')[1]; if (!/hidden: true/.test(code)) { const title = /title: '([^']+)'/.exec(code)[1]; assert.ok(list.includes(`**${title}**`), title); } }
});

test('the module in the guide uses pieces that exist', () => {
  for (const [, code] of modules.matchAll(/```js\r?\n([\s\S]*?)```/g)) for (const [, names, from] of code.matchAll(/import \{ ([^}]+) \} from '\/app\/([^']+)'/g)) { const file = text('public/app/' + from); for (const name of names.split(',').map(x => x.trim())) assert.match(file, new RegExp(`export (?:async )?(?:const|function|\\{[^}]*?)\\s*(?:\\w+, )*${name}\\b`), `${from}: ${name}`); }
});

test('everything the guide hands to a module is really handed over', async () => {
  Object.assign(globalThis, { location: { origin: 'http://studio.test' }, addEventListener() {}, BroadcastChannel: class { postMessage() {} } });
  const { createContext } = await import('../public/app/context.js'), { ctx } = createContext({ id: 'hello-1', def: { id: 'hello' }, host: {}, slot: {}, compact: true, hooks: { record: () => ({ channel: 'A' }), changed() {} } });
  for (const entry of named('## ctx 里有什么')) { const path = entry.split('(')[0].split('.'); let at = ctx; for (const name of path) { assert.ok(name in at, entry); at = at[name]; } }
});

test('every interface in the guide answers', async () => {
  const { get, post, close } = await serve();
  try {
    const known = r => !(r.status === 404 && r.body.error === '没有这个接口');
    assert.equal(known(await get('nothing-here')), false); for (const name of named('## 常用接口')) assert.ok(known(await get(name)), 'GET ' + name); for (const name of named('## 常用接口', 1)) assert.ok(known(await post(name, {})), 'POST ' + name);
  } finally { await close(); }
});
