import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { demoMarket } from '../core/demo-market.mjs';
import { prepare } from '../core/market.mjs';
import { folderId, importFolder, loadDataset } from './importer.mjs';

export function createDatasets(dir, state, journal, { markets = [], tell = () => {} } = {}) {
  const root = join(dir, 'datasets');
  mkdirSync(root, { recursive: true });
  const loaded = new Map(), opened = new Map(); let job = null;
  // A market from a pack keeps itself up to date: it may hand out a longer history from one day to the next.
  const cacheOf = id => join(dir, 'cache', id), there = m => m.available({ cache: cacheOf(m.id) });
  const packed = id => { const m = markets.find(x => x.id === id && there(x)); if (!m) return null; if (!opened.has(id)) opened.set(id, m.open({ cache: cacheOf(id), tell: (name, data) => tell(name, { id, ...data }) })); return opened.get(id); };
  const metaOf = id => { try { return JSON.parse(readFileSync(join(root, id, 'meta.json'), 'utf8')); } catch { return null; } };
  const get = id => {
    if (typeof id !== 'string' || !/^[\w-]{1,60}$/.test(id)) return null;
    const own = packed(id); if (own) { const market = own.market(); return !market || market.byId ? market : prepare(market); }
    if (!loaded.has(id)) {
      const market = id === 'demo' ? demoMarket() : existsSync(join(root, id, 'meta.json')) ? prepare(loadDataset(join(root, id))) : null;
      if (!market) return null;
      // One local market is kept in memory besides the demo.
      for (const key of loaded.keys()) if (key !== 'demo' && key !== id) loaded.delete(key);
      loaded.set(id, market);
    }
    return loaded.get(id);
  };
  const unsealed = id => journal.list('unseal').some(e => e.dataset === id);
  // Price jumps after the seal would give away what happened there, so only their number is told.
  const quality = meta => {
    const q = meta.quality;
    if (!q || !meta.sealedFrom || unsealed(meta.id)) return q || null;
    const jumps = q.jumps.filter(j => j.date < meta.sealedFrom);
    return { ...q, jumps, sealedJumps: q.jumps.length - jumps.length };
  };
  const self = {
    get, quality,
    // Why a market that exists cannot be opened yet.
    waiting: id => opened.get(id)?.busy?.() || null,
    current: () => get(state.get('dataset') || 'demo') || get('demo'),
    list: () => [{ id: 'demo', name: '模拟市场', kind: 'demo' }, ...markets.filter(there).map(({ id, name, note }) => ({ id, name, note, kind: 'pack', busy: opened.get(id)?.busy?.() || null })), ...readdirSync(root).map(metaOf).filter(Boolean).map(m => ({ id: m.id, name: m.name, kind: m.kind, stocks: m.symbols.length, from: m.dates[0], to: m.dates.at(-1), importedAt: m.importedAt }))],
    unsealed,
    // The last day research may read. Everything after it needs a recorded unsealing.
    limit(market) {
      if (!market.sealedFrom || unsealed(market.id)) return market.dates.length - 1;
      const i = market.dates.findIndex(d => d >= market.sealedFrom);
      return i < 0 ? market.dates.length - 1 : Math.max(0, i - 1);
    },
    dayOf(market, date) {
      const limit = self.limit(market);
      if (!date) return limit;
      let lo = 0, hi = market.dates.length - 1;
      while (lo < hi) { const mid = lo + hi + 1 >> 1; if (market.dates[mid] <= date) lo = mid; else hi = mid - 1; }
      return Math.min(lo, limit);
    },
    startImport({ path, name, sealedFrom }) {
      if (job?.running) throw Object.assign(new Error('已有导入任务在进行'), { status: 409 });
      if (typeof path !== 'string' || !existsSync(path)) throw Object.assign(new Error('找不到这个文件夹'), { status: 400 });
      const title = String(name || '').trim().slice(0, 40) || '本地行情', id = folderId(path);
      job = { running: true, id, name: title, done: 0, total: 0, error: null };
      importFolder(path, join(root, id), { id, name: title, sealedFrom, opened: unsealed(id), onProgress: p => Object.assign(job, p) })
        .then(meta => { loaded.delete(id); Object.assign(job, { running: false, stocks: meta.symbols.length, quality: quality(meta) }); })
        .catch(error => Object.assign(job, { running: false, error: error.message }));
      return job;
    },
    job: () => job,
    close() { for (const m of opened.values()) m.close?.(); opened.clear(); }
  };
  return self;
}
