// Outlines as plain data. A project is a name and a list of headings, each { id, title, text, go, kids }.
// The usual mind-map files are read right here in the page; nothing of them is sent anywhere.
export const MOST = 3000;
const uid = () => 'n' + Math.random().toString(36).slice(2, 9);
const line = (x, n = 200) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n), block = x => String(x ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 8000);
export const heading = (title = '', more = {}) => ({ id: uid(), title, kids: [], ...more });

// ---------- finding and moving ----------
export function walk(nodes, fn, depth = 0) { for (const n of nodes) { fn(n, depth); walk(n.kids, fn, depth + 1); } }
export const count = nodes => { let n = 0; walk(nodes, () => n++); return n; };
export function locate(nodes, id, path = []) {
  for (const [at, node] of nodes.entries()) { if (node.id === id) return { node, list: nodes, at, path }; const deeper = locate(node.kids, id, [...path, node]); if (deeper) return deeper; }
  return null;
}
// All of these change the tree they are given and say which heading to look at next.
export const edit = {
  after(nodes, id, inside = false) { const { node, list, at } = locate(nodes, id), fresh = heading(); if (inside && node.kids.length) node.kids.unshift(fresh); else list.splice(at + 1, 0, fresh); return fresh.id; },
  indent(nodes, id) { const { node, list, at } = locate(nodes, id); if (at) { list.splice(at, 1); list[at - 1].kids.push(node); } return id; },
  outdent(nodes, id) { const { node, list, at, path } = locate(nodes, id), up = path.at(-1); if (up) { list.splice(at, 1); const out = locate(nodes, up.id); out.list.splice(out.at + 1, 0, node); } return id; },
  move(nodes, id, way) { const { node, list, at } = locate(nodes, id), to = at + way; if (to >= 0 && to < list.length) { list.splice(at, 1); list.splice(to, 0, node); } return id; },
  remove(nodes, id) { const order = []; walk(nodes, n => order.push(n.id)); const { list, at } = locate(nodes, id), before = order[order.indexOf(id) - 1]; list.splice(at, 1); return before ?? nodes[0]?.id ?? null; }
};

// ---------- outside data ----------
// Only titles, notes and a known shape get in, never more than the studio can draw.
export function tidy(raw, left = { n: MOST }, depth = 0, seen = new Set()) {
  const out = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (left.n <= 0) break; if (!x || typeof x !== 'object') continue; left.n--;
    const id = typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) && !seen.has(x.id) ? x.id : uid(); seen.add(id);
    const title = line(x.title), text = block(x.text), kids = depth < 40 ? tidy(x.kids, left, depth + 1, seen) : [];
    if (!title && !text && !kids.length) { left.n++; continue; }
    const go = x.go && /^[a-z][\w-]{0,30}$/.test(x.go.type) ? { type: x.go.type, ...(typeof x.go.settings?.id === 'string' && { settings: { id: line(x.go.settings.id, 40) } }) } : null;
    out.push({ id, title: title || line(text, 40) || '没有标题', ...(text && { text }), ...(go && { go }), ...(/^[A-Z]{1,6}$/.test(x.needs) && { needs: x.needs, ...(x.proxy && { proxy: true }) }), kids });
  }
  return out;
}

// Enough of the zip format to take one file out of it.
async function unzip(bytes, wanted) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let end = bytes.length - 22; while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('这个文件打不开，可能没有下载完整');
  let at = v.getUint32(end + 16, true);
  for (let left = v.getUint16(end + 10, true); left && at + 46 <= bytes.length && v.getUint32(at, true) === 0x02014b50; left--) {
    const [name, extra, more] = [28, 30, 32].map(k => v.getUint16(at + k, true)), from = v.getUint32(at + 42, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)) === wanted) {
      const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), part = bytes.subarray(start, start + v.getUint32(at + 20, true));
      if (!v.getUint16(at + 10, true)) return new TextDecoder().decode(part);
      const reader = new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), decoder = new TextDecoder(); let text = '', size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) return text + decoder.decode(); size += value.length; if (size > 40 << 20) throw new Error('文件太大了'); text += decoder.decode(value, { stream: true }); }
    }
    at += 46 + name + extra + more;
  }
  return null;
}

// Each reader returns a list of { title, text, kids }.
const named = (el, ...names) => names.reduce((list, name) => list.flatMap(x => [...x.children].filter(c => c.localName === name)), [el]), attr = (el, ...names) => names.map(k => el.getAttribute(k)).find(Boolean);
const xmind = t => ({ title: t.title, text: t.notes?.plain?.content, kids: [...t.children?.attached || [], ...t.children?.detached || []].map(xmind) });
const xmind8 = el => ({ title: named(el, 'title')[0]?.textContent, text: named(el, 'notes', 'plain')[0]?.textContent, kids: named(el, 'children', 'topics').filter(t => attr(t, 'type') !== 'summary').flatMap(t => named(t, 'topic')).map(xmind8) });
const manager = el => ({ title: attr(named(el, 'Text')[0] || el, 'PlainText'), text: attr(named(el, 'NotesGroup', 'NotesXhtmlData')[0] || el, 'PreviewPlainText'), kids: named(el, 'SubTopics', 'Topic').map(manager) });
const freemind = el => { const rich = kind => named(el, 'richcontent').find(r => attr(r, 'TYPE') === kind)?.textContent; return { title: attr(el, 'TEXT') || rich('NODE'), text: rich('NOTE'), kids: named(el, 'node').map(freemind) }; };
const opml = el => ({ title: attr(el, 'text', 'title'), text: attr(el, '_note', 'note'), kids: named(el, 'outline').map(opml) });
function xml(text) {
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement, kind = root.localName;
  if (root.querySelector('parsererror') || kind === 'parsererror') throw new Error('这个文件的格式有错误，打不开');
  if (kind === 'map') return named(root, 'node').map(freemind);
  if (kind === 'opml') { const list = named(root, 'body', 'outline').map(opml), title = named(root, 'head', 'title')[0]?.textContent; return title && list.length > 1 ? [{ title, kids: list }] : list; }
  if (kind === 'xmap-content') return named(root, 'sheet', 'topic').map(xmind8);
  if (kind === 'Map') return named(root, 'OneTopic', 'Topic').map(manager);
  throw new Error('认不出这种文件');
}

// JSON comes in many dialects; what they share is a title and a list of children.
const label = x => ['title', 'text', 'topic', 'name', 'label'].map(k => x[k] ?? x.data?.[k]).find(v => typeof v === 'string' && v.trim()), below = x => { const v = ['kids', 'children', 'nodes', 'ideas', 'items'].map(k => x[k] ?? x.data?.[k]).find(v => v && typeof v === 'object'); return !v ? null : Array.isArray(v) ? v : Object.entries(v).sort((a, b) => a[0] - b[0]).map(([, y]) => y); };
const loose = x => ({ id: x.id, title: label(x), text: x.note ?? x.data?.note ?? (x.title && x.text), go: x.go, kids: (below(x) || []).filter(y => y && typeof y === 'object').map(loose) });
const seed = (x, depth = 0) => !x || typeof x !== 'object' || depth > 5 ? null : Array.isArray(x) ? x.length && x.every(y => y && typeof y === 'object' && label(y)) ? x : x.map(y => seed(y, depth + 1)).find(Boolean) : label(x) && below(x) ? [x] : Object.values(x).map(y => seed(y, depth + 1)).find(Boolean);
function json(text) { const x = JSON.parse(text); if (Array.isArray(x) && x[0]?.rootTopic) return x.map(s => xmind(s.rootTopic)); const found = seed(x); return found ? found.map(loose) : []; }

// Markdown, an indented list, or the numbering people use when they indent nothing.
const NUMBERED = [/^第[一二三四五六七八九十百\d]+[章节篇部]/, /^[一二三四五六七八九十]+[、.．]/, /^[（(][一二三四五六七八九十]+[）)]/, /^\d+[、.．)）](?!\d)/, /^\d+(\.\d+)+/, /^[（(]\d+[）)]/, /^[①-⑳]/];
export function fromText(source) {
  const rows = source.replace(/^\uFEFF/, '').split(/\r?\n/), rank = row => NUMBERED.findIndex(r => r.test(row)), marked = rows.some(r => /^#{1,6}\s+\S/.test(r)), flat = !marked && !rows.some(r => /^[\t ]+\S/.test(r)) && new Set(rows.map(r => rank(r.trim())).filter(k => k >= 0)).size > 1;
  const top = [], stack = []; let code = false;
  const put = (depth, title) => { const n = { title: title.replace(/^\[[ xX]\]\s*/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)(.+?)\1/g, '$2'), text: '', kids: [] }; while (stack.length && stack.at(-1).depth >= depth) stack.pop(); (stack.at(-1)?.n.kids || top).push(n); stack.push({ depth, n }); };
  for (const raw of rows) {
    const row = raw.trim(), indent = raw.match(/^[\t ]*/)[0].replace(/\t/g, '    ').length; if (/^```/.test(row)) { code = !code; continue; } if (!row) continue;
    const head = !code && /^(#{1,6})\s+(.+?)\s*#*$/.exec(raw), item = !code && /^(?:[-*+•·]|\d+[.)])\s+(.+)$/.exec(row), k = flat ? rank(row) : -1;
    if (head) put(head[1].length, head[2]); else if (k >= 0) put(10 + k + (k === 4 ? (row.match(/^[\d.]+/)[0].match(/\./g).length - 1) / 10 : 0), row); else if (item && !flat) put(10 + indent, item[1]); else if ((marked || flat) && stack.length) stack.at(-1).n.text += (stack.at(-1).n.text ? '\n' : '') + row; else put(10 + indent, row);
  }
  return top;
}

const decode = bytes => { if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes); try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('gb18030').decode(bytes); } };
// A single heading on top is the name of the whole thing.
export const crown = (list, name) => { const one = list.length === 1 && list[0].kids?.length ? list[0] : null, nodes = tidy(one ? one.kids : list); if (!nodes.length) throw new Error('里面没有找到标题'); return { name: line(one?.title, 30) || line(name, 30) || '导入的大纲', nodes }; };
export async function readFile(name, buffer) {
  const bytes = new Uint8Array(buffer), title = name.replace(/\.[^.]+$/, '');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const map = await unzip(bytes, 'content.json'); if (map) return crown(json(map), title);
    const old = await unzip(bytes, 'content.xml') || await unzip(bytes, 'Document.xml'); if (old) return crown(xml(old), title);
    throw new Error('认不出这种文件，可以在原来的软件里另存为 OPML 或 Markdown 再导入');
  }
  const text = decode(bytes), first = text.replace(/^\uFEFF/, '').trimStart()[0];
  try { return crown(first === '<' ? xml(text.replace(/^\uFEFF/, '').trimStart()) : first === '{' || first === '[' && /\.(json|km|mup|pos)$/i.test(name) ? json(text) : fromText(text), title); }
  catch (error) { throw error instanceof SyntaxError ? new Error('这个文件的格式有错误，打不开') : error; }
}

// ---------- going out ----------
const safe = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/\n/g, '&#10;');
export const toOpml = ({ name, nodes }) => { const go = (n, pad) => `${pad}<outline text="${safe(n.title)}"${n.text ? ` _note="${safe(n.text)}"` : ''}${n.kids.length ? `>\n${n.kids.map(k => go(k, pad + '  ')).join('\n')}\n${pad}</outline>` : '/>'}`; return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n<head><title>${safe(name)}</title></head>\n<body>\n${nodes.map(n => go(n, '  ')).join('\n')}\n</body>\n</opml>\n`; };
export const toMarkdown = ({ name, nodes }) => { const out = [`# ${name}`, '']; walk(nodes, (n, d) => { if (!d) out.push(`## ${n.title}`, ...(n.text ? ['', n.text] : []), ''); else out.push(`${'  '.repeat(d - 1)}- ${n.title}`, ...(n.text ? n.text.split('\n').map(t => '  '.repeat(d) + t) : [])); }); return out.join('\n').replace(/(\n- [^\n]*)\n(## )/g, '$1\n\n$2') + '\n'; };
