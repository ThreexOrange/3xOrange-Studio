// npm run import -- <folder> [name] [sealedFrom]
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { folderId, importFolder } from './importer.mjs';
import { ROOT } from './index.mjs';
import { createJournal } from './store.mjs';

const [folder, name = '本地行情', sealedFrom = 'none'] = process.argv.slice(2);
if (!folder || !existsSync(folder)) { console.error('用法：npm run import -- <行情文件夹> [名称] [封存起始日，不写表示不封存]'); process.exit(1); }
const id = folderId(folder), started = Date.now();
const data = process.env.STUDIO_DATA ? resolve(process.env.STUDIO_DATA) : join(ROOT, 'data'), opened = createJournal(data).list('unseal').some(e => e.dataset === id);
const meta = await importFolder(folder, join(data, 'datasets', id), { id, name, sealedFrom: sealedFrom === 'none' ? null : sealedFrom, opened, onProgress: p => { if (p.done % 25 === 0 || p.done === p.total) console.log(`${p.done}/${p.total} ${p.file}`); } }).catch(error => { console.error('导入失败：' + error.message); process.exit(1); });
const { skipped, bad, fixed, jumps } = meta.quality;
console.log(`完成：${meta.symbols.length} 个标的，${meta.dates[0]} 至 ${meta.dates.at(-1)}，用时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
console.log(`跳过 ${skipped.length} 个文件，丢弃坏行 ${bad}，修正高低价 ${fixed}，隔夜巨幅跳空 ${jumps.length}（其中 ${jumps.filter(j => j.kind !== 'crash').length} 处断开，${jumps.filter(j => j.kind === 'crash').length} 处当作真实暴跌保留）`);
console.log('3xOrange Studio 如果正开着，重新启动后就能在数据集菜单里看到。');
