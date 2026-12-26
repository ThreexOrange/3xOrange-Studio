// Optional strategy packs. Each private/<name>/index.mjs can add chart overlays, strategies and
// data sets. A strategy with `test` judges one stock at a time; one with `run` handles all of them
// at once, positions and money included.
// They run here, on this machine, so the browser only ever receives results.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { FAMILIES, addFamily } from '../core/signals.mjs';

// The text of a pack identifies its strategies: change the code, and running it is a new trial.
// config.json only says where things are on this computer.
const fingerprint = folder => createHash('sha256').update(readdirSync(folder, { recursive: true }).map(String).filter(f => /\.(mjs|js|json)$/.test(f) && f !== 'config.json').sort().map(f => f.replaceAll('\\', '/') + '\n' + readFileSync(join(folder, f), 'utf8').replaceAll('\r\n', '\n')).join('\n')).digest('hex').slice(0, 12);

export async function loadPacks(dir) {
  const overlays = new Map(), engines = [], markets = [], out = { overlays, engines, markets };
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name, 'index.mjs');
    if (!entry.isDirectory() || !existsSync(file)) continue;
    try {
      const { default: pack } = await import(pathToFileURL(file)), name = pack.name || pack.id || entry.name;
      for (const o of pack.overlays || []) if (typeof o.run === 'function') overlays.set(o.id, { ...o, pack: name });
      const code = pack.strategies?.length ? fingerprint(join(dir, entry.name)) : '';
      for (const x of pack.strategies || []) try { if (typeof x.run === 'function') engines.push(engine({ ...x, pack: name, code }, engines)); else addFamily({ ...x, pack: name, code }); } catch (error) { console.warn(`策略包 ${entry.name}，${error.message}`); }
      for (const x of pack.markets || []) if (/^[a-z][a-z0-9-]{2,30}$/.test(x.id || '') && x.name && typeof x.open === 'function' && typeof x.available === 'function') markets.push({ ...x, pack: name });
    } catch (error) { console.warn(`策略包 ${entry.name} 没有加载：${error.message}`); }
  }
  return out;
}

function engine(x, others) {
  const no = why => { throw new Error(`策略 ${x.id || ''}：${why}`); };
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(x.id || '')) no('编号要写成 P01 这样，大写字母开头');
  if (FAMILIES.some(f => f.id === x.id) || others.some(e => e.id === x.id)) no('这个编号已经有了');
  if (!x.name) no('需要 name');
  for (const p of [...x.params || [], ...x.goal || []]) if (!/^\w{1,20}$/.test(p.id || '') || ![p.value, p.min, p.max, p.step].every(Number.isFinite)) no(`参数 ${p.id || ''} 需要 value、min、max、step`);
  return x;
}
