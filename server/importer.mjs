// Turns a folder of price files into one compact daily data set.
// Accepts .csv, .csv.gz and .json with time/open/high/low/close/volume columns.
// Intraday files are folded into sessions; the original files stay where they are.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { hash } from '../core/math.mjs';

const TIME = ['end', 'datetime', 'timestamp', 'date', 'time', 'start'];
const FILE = /\.(csv|csv\.gz|json)$/i;
const JUMP = Math.log(4);          // an overnight move this large needs a second look
const SPLITS = [4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];

// A huge overnight rise is never taken at face value: it would invent a winner. A huge fall is kept, because dropping it would hide real losses,
// unless its size is that of an ordinary share split.
export function jumpKind(before, open) {
  const move = Math.log(open / before);
  if (Math.abs(move) <= JUMP) return null;
  if (move > 0) return 'rise';
  const times = before / open;
  return SPLITS.some(k => Math.abs(times / k - 1) < 0.02) ? 'split' : 'crash';
}

const seconds = text => {
  if (typeof text === 'number' || /^\d{9,13}$/.test(text)) { const n = Number(text); return n > 1e11 ? n / 1000 : n; }
  const iso = String(text).trim().replace(' ', 'T');
  return Date.parse(iso.length <= 10 ? iso + 'T00:00:00Z' : /[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z') / 1000;
};

export function parseBars(path) {
  let text = readFileSync(path);
  if (/\.gz$/i.test(path)) text = gunzipSync(text);
  text = text.toString('utf8');
  if (/\.json$/i.test(path)) {
    const raw = JSON.parse(text), src = raw.bars || raw.data || raw;
    if (Array.isArray(src)) return src.map(r => ({ time: seconds(r.time ?? r.t ?? r.date ?? r.datetime), session: null, o: +(r.open ?? r.o), h: +(r.high ?? r.h), l: +(r.low ?? r.l), c: +(r.close ?? r.c), v: +(r.volume ?? r.v ?? 0) }));
    const key = src.time ? 'time' : src.date ? 'date' : 'datetime';
    if (![key, 'open', 'high', 'low', 'close'].every(k => Array.isArray(src[k]))) throw new Error('缺少时间或开高低收列');
    return src[key].map((t, i) => ({ time: seconds(t), session: null, o: +src.open[i], h: +src.high[i], l: +src.low[i], c: +src.close[i], v: +(src.volume?.[i] ?? 0) }));
  }
  const lines = text.split(/\r?\n/), head = lines[0].replace(/^\uFEFF/, '').split(',').map(x => x.trim().toLowerCase().replace(/^"|"$/g, ''));
  const col = name => head.indexOf(name), at = TIME.map(col).find(i => i >= 0);
  const [o, h, l, c, v, session] = ['open', 'high', 'low', 'close', 'volume', 'session'].map(col);
  if (at === undefined || [o, h, l, c].some(i => i < 0)) throw new Error('缺少时间或开高低收列');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = lines[i].split(',');
    rows.push({ time: seconds(f[at]), session: session >= 0 ? f[session].slice(0, 10) : null, o: +f[o], h: +f[h], l: +f[l], c: +f[c], v: v >= 0 ? +f[v] || 0 : 0 });
  }
  return rows;
}

export function toDaily(rows) {
  const days = new Map(); let bad = 0, fixed = 0;
  for (const r of rows.filter(r => Number.isFinite(r.time)).sort((a, b) => a.time - b.time)) {
    if (![r.o, r.h, r.l, r.c].every(x => Number.isFinite(x) && x > 0)) { bad++; continue; }
    if (r.h < Math.max(r.o, r.c) || r.l > Math.min(r.o, r.c)) { fixed++; r.h = Math.max(r.h, r.o, r.c); r.l = Math.min(r.l, r.o, r.c); }
    const key = r.session || new Date(r.time * 1000).toISOString().slice(0, 10), d = days.get(key);
    if (!d) days.set(key, { date: key, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v, n: 1 });
    else { d.h = Math.max(d.h, r.h); d.l = Math.min(d.l, r.l); d.c = r.c; d.v += r.v; d.n++; }
  }
  return { days: [...days.values()], bad, fixed };
}

// One folder is one data set, however its path was typed.
export const folderId = path => { const full = resolve(path); return 'local-' + hash(process.platform === 'win32' ? full.toLowerCase() : full).toString(36); };
export const symbolOf = file => basename(file).replace(FILE, '').replace(/_(H4|H1|D1|1H|4H|1D)$/i, '').toUpperCase();

// `opened` says that the sealed part of this folder was opened before, with a recorded reason.
export async function importFolder(folder, target, { id, name, sealedFrom = null, opened = false, onProgress = () => {} }) {
  if (sealedFrom && !/^\d{4}-\d\d-\d\d$/.test(sealedFrom)) throw new Error('封存日期要写成 2024-01-01 这样');
  // Importing again may seal more, never less: that would open the seal without a record.
  const old = existsSync(join(target, 'meta.json')) ? JSON.parse(readFileSync(join(target, 'meta.json'), 'utf8')) : null;
  if (old?.sealedFrom && !opened && !(sealedFrom && sealedFrom <= old.sealedFrom)) throw new Error(`这个文件夹原来从 ${old.sealedFrom} 开始封存，重新导入不能推后。要看之后的行情，请用“打开封存段”。`);
  const files = readdirSync(folder).filter(f => FILE.test(f) && statSync(join(folder, f)).isFile()).sort();
  const stocks = [], skipped = [], jumps = []; let bad = 0, fixed = 0, intraday = null;
  for (let i = 0; i < files.length; i++) {
    const path = join(folder, files[i]);
    try {
      const rows = parseBars(path), daily = toDaily(rows);
      if (daily.days.length < 60) throw new Error('不足 60 个交易日');
      bad += daily.bad; fixed += daily.fixed;
      const perDay = rows.length / daily.days.length;
      if (perDay > 1.2 && !intraday) intraday = perDay < 3.5 ? '4h' : perDay < 9 ? '1h' : null;
      stocks.push({ id: symbolOf(files[i]), file: files[i], days: daily.days });
    } catch (error) { skipped.push({ file: files[i], reason: error.message }); }
    onProgress({ done: i + 1, total: files.length, file: files[i] });
    if (i % 4 === 3) await new Promise(r => setImmediate(r));
  }
  if (!stocks.length) throw new Error('没有找到可用的行情文件');
  // The calendar keeps days on which a real share of the listed stocks traded.
  const seen = new Map(), first = new Map(), last = new Map();
  for (const s of stocks) { first.set(s, s.days[0].date); last.set(s, s.days.at(-1).date); for (const d of s.days) seen.set(d.date, (seen.get(d.date) || 0) + 1); }
  const dates = [...seen.keys()].sort().filter(d => { const alive = stocks.filter(s => first.get(s) <= d && last.get(s) >= d).length; return seen.get(d) >= Math.max(1, alive * 0.2); });
  const index = new Map(dates.map((d, i) => [d, i])), meta = [], blocks = [];
  let offset = 0;
  for (const s of stocks) {
    const days = s.days.filter(d => index.has(d.date)), n = days.length;
    if (n < 60) { skipped.push({ file: s.file, reason: '与交易日历对不上' }); continue; }
    const day = new Int32Array(n), seg = new Int32Array(n), price = new Float32Array(n * 4), volume = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      const d = days[t], p = days[t - 1];
      day[t] = index.get(d.date);
      const jump = t > 0 ? jumpKind(p.c, d.o) : null, broken = jump === 'rise' || jump === 'split', hole = t > 0 && day[t] - day[t - 1] > 10;
      seg[t] = t ? seg[t - 1] + (broken || hole ? 1 : 0) : 0;
      if (jump) jumps.push({ id: s.id, date: d.date, from: p.c, to: d.o, kind: jump });
      price.set([d.o, d.h, d.l, d.c], t * 4); volume[t] = d.v;
    }
    meta.push({ id: s.id, name: s.id, n, offset, file: s.file });
    for (const a of [day, seg, price, volume]) blocks.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    offset += n * (4 + 4 + 16 + 8);
  }
  mkdirSync(target, { recursive: true });
  const bars = Buffer.concat(blocks), version = createHash('sha256').update(JSON.stringify([dates, meta])).update(bars).digest('hex').slice(0, 16);
  const put = (file, content) => { writeFileSync(join(target, file + '.tmp'), content); renameSync(join(target, file + '.tmp'), join(target, file)); };
  put('bars.bin', bars);
  const out = {
    format: 1, id, name, kind: 'local', version, dates, symbols: meta, sealedFrom: sealedFrom || null, folder, intraday, sources: ['K'], importedAt: new Date().toISOString(),
    quality: { files: files.length, skipped, bad, fixed, jumps },
    notes: ['股票池只包含文件夹里现有的标的，没有完整的退市股，历史结果会偏好。', '没有行业数据，需要行业的策略显示为缺数据。']
  };
  put('meta.json', JSON.stringify(out));
  return out;
}

export function loadDataset(dir) {
  const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')), raw = readFileSync(join(dir, 'bars.bin'));
  // Copy into an aligned buffer: typed arrays cannot start at arbitrary offsets.
  const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const symbols = meta.symbols.map(({ id, name, n, offset, file }) => {
    const day = new Int32Array(buffer.slice(offset, offset + n * 4)), seg = new Int32Array(buffer.slice(offset + n * 4, offset + n * 8));
    const price = new Float32Array(buffer.slice(offset + n * 8, offset + n * 24)), v = new Float64Array(buffer.slice(offset + n * 24, offset + n * 32));
    const pick = k => Float64Array.from({ length: n }, (_, t) => price[t * 4 + k]);
    return { id, name, file, day, seg, o: pick(0), h: pick(1), l: pick(2), c: pick(3), v };
  });
  return { ...meta, symbols };
}
