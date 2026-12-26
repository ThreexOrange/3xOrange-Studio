// The whole back end: a loopback-only file server plus a small JSON interface.
import http from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createState, createJournal } from './store.mjs';
import { createDatasets } from './datasets.mjs';
import { createApi } from './api.mjs';
import { loadPacks } from './packs.mjs';
import { createScripts } from './scripts.mjs';
import { claim } from './single.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain', '.png': 'image/png', '.woff2': 'font/woff2' };
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const LIMIT = 4 << 20;

export async function createServer({ data = join(ROOT, 'data'), packs = join(ROOT, 'private') } = {}) {
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const listeners = new Set(), tell = (name, data) => { const text = `data: ${JSON.stringify({ name, data })}\n\n`; for (const res of listeners) res.write(text); };
  const state = createState(data), journal = createJournal(data), extra = await loadPacks(packs), datasets = createDatasets(data, state, journal, { markets: extra.markets, tell }), scripts = createScripts(join(data, 'scripts'));
  const api = createApi({ root: ROOT, state, journal, datasets, ...extra, scripts, version });
  const send = (res, status, body) => { const text = JSON.stringify(body); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(text); };

  async function read(req) {
    let size = 0; const parts = [];
    for await (const part of req) { size += part.length; if (size > LIMIT) throw Object.assign(new Error('内容太大'), { status: 413 }); parts.push(part); }
    try { return parts.length ? JSON.parse(Buffer.concat(parts)) : {}; } catch { throw Object.assign(new Error('不是有效的 JSON'), { status: 400 }); }
  }

  function file(req, res, path) {
    const [base, rest] = path.startsWith('/core/') ? [join(ROOT, 'core'), path.slice(6)] : [join(ROOT, 'public'), path === '/' ? 'index.html' : path.slice(1)];
    const full = resolve(base, decodeURIComponent(rest)); let info;
    if (!full.startsWith(base + sep) || !TYPES[extname(full)]) return send(res, 404, { error: '没有这个文件' });
    try { info = statSync(full); } catch { return send(res, 404, { error: '没有这个文件' }); }
    const tag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`, head = { etag: tag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': POLICY };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
    res.writeHead(200, { ...head, 'content-type': TYPES[extname(full)] + '; charset=utf-8', 'content-length': info.size });
    if (req.method === 'HEAD') return res.end();
    createReadStream(full).on('error', () => res.destroy()).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      // Only this machine may talk to the service, and only under its own name: a web page
      // elsewhere cannot reach it by pointing a domain at 127.0.0.1.
      const { port } = server.address(), host = String(req.headers.host || '');
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) return send(res, 403, { error: '只接受本机访问' });
      const url = new URL(req.url, 'http://' + host);
      if (!url.pathname.startsWith('/api/')) return ['GET', 'HEAD'].includes(req.method) ? file(req, res, url.pathname) : send(res, 405, { error: '不支持' });
      if (url.pathname === '/api/events' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.write(':\n\n'); listeners.add(res); req.on('close', () => listeners.delete(res)); return; }
      if (req.method !== 'GET' && (req.headers['x-studio'] !== '1' || !String(req.headers['content-type']).startsWith('application/json'))) return send(res, 403, { error: '缺少来源标记' });
      send(res, 200, await api(req.method, url.pathname.slice(5), url.searchParams, req.method === 'GET' ? null : await read(req)));
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent) send(res, error.status || 500, { error: error.status ? error.message : '计算出错：' + error.message });
      else res.destroy();
    }
  });
  server.on('close', () => { state.flush(); datasets.close(); scripts.close(); });
  return { server, state, journal, datasets };
}

const listen = (server, port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.off('error', no); ok(server.address().port); }); });

function open(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', 'msedge', '--app=' + url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => console.log('请手动打开 ' + url)).unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // --port=4860 --data=<folder> --packs=<folder> --open; the first three may also come from the environment.
  // --attached is for the desktop program: the address goes to it, and when it lets go of the line, that is the end.
  const option = (name, env) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) || process.env[env], place = (name, env) => option(name, env) && resolve(option(name, env)), has = name => process.argv.includes('--' + name);
  const data = place('data', 'STUDIO_DATA') || join(ROOT, 'data'), wanted = Number(option('port', 'PORT') || 4860), attached = has('attached'), show = has('open'), say = (text, url) => console.log(attached ? `READY ${url}` : `${text}：${url}`);
  const only = await claim(data);
  if (only.other) { say('3xOrange Studio 已经在运行', only.other); if (show) open(only.other); process.exit(0); }
  const app = await createServer({ data, packs: place('packs', 'STUDIO_PACKS') }); let port = 0;
  for (let p = wanted; p < wanted + 12 && !port; p++) try { port = await listen(app.server, p); } catch (error) { if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error; }
  if (!port) { console.error('找不到可用端口，请用 --port= 指定'); process.exit(1); }
  const url = `http://127.0.0.1:${port}`; only.ready(url); say('3xOrange Studio 已启动', url);
  process.on('exit', () => app.state.flush());
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
  if (attached) { process.stdin.on('end', () => process.exit(0)).on('error', () => process.exit(0)); process.stdin.resume(); }
  if (show) open(url);
}
