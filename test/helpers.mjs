import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { prepare } from '../core/market.mjs';
import { createServer } from '../server/index.mjs';

// A service of its own in a folder of its own. `packs` may put strategy packs into that folder first.
export async function serve({ packs } = {}) {
  const dir = mkdtempSync(join(tmpdir(), '3xorange-studio-')); packs?.(join(dir, 'packs'));
  const app = await createServer({ data: join(dir, 'data'), packs: join(dir, 'packs') }); await new Promise(ok => app.server.listen(0, '127.0.0.1', ok));
  const { port } = app.server.address(), base = `http://127.0.0.1:${port}`, answer = async r => ({ status: r.status, body: await r.json() });
  return {
    app, dir, base,
    get: async path => answer(await fetch(`${base}/api/${path}`)),
    post: async (path, body, headers = { 'x-studio': '1', 'content-type': 'application/json' }) => answer(await fetch(`${base}/api/${path}`, { method: 'POST', headers, body: JSON.stringify(body) })),
    raw: (path, headers = {}, method = 'GET') => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port, path, method, headers }, res => { let text = ''; res.on('data', d => text += d).on('end', () => ok({ status: res.statusCode, text })); }); r.on('error', no); r.end(); }),
    close: () => new Promise(ok => { app.server.close(() => { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); ok(); }); app.server.closeAllConnections(); })
  };
}

export const calendar = (n, from = '2020-01-01') => {
  const out = [], d = new Date(from + 'T00:00:00Z');
  while (out.length < n) { if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
};
// bars: [open, high, low, close, volume?]
export function stock(id, bars, extra = {}) {
  const pick = (k, d) => Float64Array.from(bars, b => b[k] ?? d);
  return { id, name: id, day: Int32Array.from(bars, (_, i) => i), o: pick(0), h: pick(1), l: pick(2), c: pick(3), v: pick(4, 1e6), ...extra };
}
export const flat = (n, price = 10, wobble = 0.1) => Array.from({ length: n }, (_, i) => [price, price + wobble, price - wobble, price + (i % 2 ? wobble : -wobble) / 2, 1e6]);
export const market = (stocks, n = Math.max(...stocks.map(s => s.c.length))) => prepare({ id: 't', name: 't', kind: 'demo', dates: calendar(n), symbols: stocks, notes: [] });
