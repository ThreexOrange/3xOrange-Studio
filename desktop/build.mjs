// npm run exe: the whole studio in one Windows program. The compiler comes with Windows and Node.js
// is the one running this; only the two WebView2 files have to be found somewhere.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..'), work = join(here, 'build'), NAME = '3xOrange Studio';
const stop = text => { console.error(text); process.exit(1); }, print = data => createHash('sha256').update(data).digest('hex').slice(0, 12), size = n => (n / 1e6).toFixed(1) + ' MB';
if (process.platform !== 'win32' || process.arch !== 'x64') stop('只能在 64 位 Windows 上打包。');
const csc = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'); if (!existsSync(csc)) stop('没有找到 Windows 自带的 C# 编译器：' + csc);
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
mkdirSync(work, { recursive: true });

// ---------- WebView2 ----------
// From desktop/webview2, a NuGet cache or a Visual Studio on this machine. Nothing is downloaded.
const CORE = 'Microsoft.Web.WebView2.Core.dll', LOADER = 'WebView2Loader.dll', inside = dir => { try { return readdirSync(dir).map(x => join(dir, x)); } catch { return []; } };
const packages = inside(join(process.env.NUGET_PACKAGES || join(homedir(), '.nuget', 'packages'), 'microsoft.web.webview2')).sort().reverse();
const studios = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].flatMap(p => inside(join(p || '', 'Microsoft Visual Studio', '2022'))).map(p => join(p, 'Common7', 'IDE'));
const pick = list => list.find(existsSync), core = pick([join(here, 'webview2', CORE), ...packages.flatMap(p => [join(p, 'lib', 'net462', CORE), join(p, 'lib', 'net45', CORE)]), ...studios.map(p => join(p, 'PrivateAssemblies', CORE))]);
const loader = pick([join(here, 'webview2', LOADER), ...packages.map(p => join(p, 'runtimes', 'win-x64', 'native', LOADER)), ...studios.map(p => join(p, 'CommonExtensions', 'Microsoft', 'Markdown', 'runtimes', 'win-x64', 'native', LOADER))]);
if (!core || !loader) stop(`没有找到 WebView2 的两个文件。请从 NuGet 下载 Microsoft.Web.WebView2，把 lib\\net462\\${CORE} 和 runtimes\\win-x64\\native\\${LOADER} 放进 ${join(here, 'webview2')}`);

// ---------- what goes in ----------
// Only the open part. Data and private strategy packs stay in their folders, the program reads them from there.
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const files = [...['server', 'core', 'public'].flatMap(d => walk(join(root, d))), ...['package.json', 'README.md'].map(f => join(root, f))].sort(), parts = [];
const int = n => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; }, text = s => { const b = Buffer.from(s, 'utf8'), head = []; let n = b.length; do { head.push(n > 127 ? n & 127 | 128 : n); n >>= 7; } while (n); return Buffer.concat([Buffer.from(head), b]); };
parts.push(int(files.length)); for (const f of files) { const data = readFileSync(f); parts.push(text(relative(root, f).replaceAll('\\', '/')), int(data.length), data); }
const app = Buffer.concat(parts), node = readFileSync(process.execPath), stamps = { node: print(node), app: print(app), loader: print(readFileSync(loader)) };
const packed = join(work, `node-${stamps.node}.bin`); if (!existsSync(packed)) { for (const old of inside(work).filter(f => /node-\w+\.bin$/.test(f))) rmSync(old); console.log(`压缩 Node.js ${process.version}…`); writeFileSync(packed, deflateRawSync(node, { level: 9 })); }
writeFileSync(join(work, 'app.bin'), deflateRawSync(app, { level: 9 })); writeFileSync(join(work, 'stamps.txt'), Object.entries(stamps).map(x => x.join('=')).join('\n')); copyFileSync(core, join(work, CORE));
writeFileSync(join(work, 'version.cs'), '\ufeff' + [`Title("${NAME}")`, `Product("${NAME}")`, `FileVersion("${version}.0")`, `InformationalVersion("${version}")`, `Version("${version}.0")`].map(x => `[assembly: System.Reflection.Assembly${x}]`).join('\n') + '\n');

// ---------- compile ----------
const out = join(root, NAME + '.exe'), rsp = join(work, 'build.rsp'), resource = (file, name) => `/resource:"${file}",${name}`;
try { rmSync(out, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch { stop(`${NAME} 正开着，先关掉它再打包。`); }
writeFileSync(rsp, ['/nologo', '/utf8output', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/warn:4', `/out:"${out}"`, `/win32icon:"${join(here, 'icon.ico')}"`, `/win32manifest:"${join(here, 'app.manifest')}"`,
  ...['System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.IO.Compression.dll', join(work, CORE)].map(r => `/reference:"${r}"`),
  resource(packed, 'node'), resource(join(work, 'app.bin'), 'app'), resource(join(work, 'stamps.txt'), 'stamps'), resource(join(work, CORE), 'webview2'), resource(loader, 'loader'), resource(join(here, 'icon.ico'), 'icon'), `"${join(work, 'version.cs')}"`, `"${join(here, 'host.cs')}"`].join('\r\n'));
const done = spawnSync(csc, ['/noconfig', '@' + rsp], { encoding: 'utf8' }); if (done.stdout.trim()) console.log(done.stdout.trim()); if (done.status !== 0) stop('没有编译成功。');
console.log(`${out}\n${size(statSync(out).size)}，版本 ${version}，Node.js ${process.version}，${files.length} 个程序文件`);
