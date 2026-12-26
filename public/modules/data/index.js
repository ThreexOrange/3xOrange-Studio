import { field, h, icon, modal, num, tag, toast } from '/app/ui.js';
import { SOURCES } from '/app/research.js';
import { useDataset } from '/app/state.js';

const STATE = { ready: ['可检验', 'good'], locked: ['还没运行', 'accent'], busy: ['计算中'], missing: ['缺数据'], other: ['不在这里检验'] };
export default {
  title: '数据', group: '记录', order: 2, icon: 'data', words: /数据来源|数据|封存/, desc: '现在这份数据有什么、缺什么。点进去导入本机行情、管理封存段',
  min: { w: 210, h: 130 }, want: { w: 320, h: 290 }, defaults: { path: '', name: '', sealedFrom: '' },
  mount(ctx) {
    const { studio, clock, api } = ctx, bar = h('div'); let job = null, timer = 0; ctx.cleanup(() => clearTimeout(timer));
    async function unseal() {
      const d = studio.dataset, reason = h('textarea', { rows: 3, maxLength: 400, autofocus: true, 'aria-label': '开封理由' });
      await modal('打开封存段', [h('p.note', `${d.sealedFrom} 之后的行情一直没有给任何模块看过。打开之后，这段数据就不能再当作“没看过的样本”，而且不能重新封上。`), field('为什么现在打开？参数定好了吗？', reason)], { actions: [{ label: '先不打开', value: null }, { label: '记录理由并打开', main: true, async run() { try { const next = await api.post('unseal', { reason: reason.value }); ctx.notice.send('journal'); useDataset(next); return true; } catch (error) { toast(error.message, { kind: 'bad' }); reason.focus(); return undefined; } } }] });
    }
    async function poll() {
      clearTimeout(timer);
      try { job = (await api.get('import')).job; } catch { return; }
      progress(); if (job?.running) timer = setTimeout(poll, 700); else if (job && !job.error && !studio.datasets.some(d => d.id === job.id)) { studio.datasets = (await api.get('dataset')).datasets; draw(); }
    }
    function progress() {
      if (!job) { bar.replaceChildren(); return; }
      bar.replaceChildren(job.running ? h('div.callout', `正在读取 ${job.done} / ${job.total || '…'} 个文件`, h('div.import-bar', h('i', { style: { width: (job.total ? job.done / job.total * 100 : 3) + '%' } }))) : job.error ? h('div.callout.warn', '导入失败：' + job.error) : h('div.callout', `导入完成：${job.name}，${job.stocks} 只股票。`, ' ', h('button.link', { type: 'button', onclick: async () => useDataset(await api.post('dataset', { id: job.id })) }, '切换过去')));
    }
    async function begin() { try { job = (await api.post('import', { path: ctx.settings.path.trim().replace(/^"|"$/g, ''), name: ctx.settings.name, sealedFrom: ctx.settings.sealedFrom || null })).job; progress(); timer = setTimeout(poll, 400); } catch (error) { toast(error.message, { kind: 'bad' }); } }
    function draw() {
      const d = studio.dataset, q = d.quality, ahead = d.sealedFrom > d.dates.at(-1), stopped = d.symbols.filter(s => s.to + 10 < d.limit).length, row = (k, v) => [h('dt', k), h('dd', v)], input = (key, props) => h('input', { value: ctx.settings[key] || '', oninput: e => ctx.save({ [key]: e.target.value }), ...props });
      const facts = h('dl.data-facts', row('时间', `${d.dates[0]} 至 ${d.dates[d.limit]}，${num(d.limit + 1, 0)} 个交易日`), row('股票', `${num(d.symbols.length, 0)} 只${stopped ? `，${num(stopped, 0)} 只已停止交易` : ''}`), d.sealedFrom && row('封存段', d.unsealed ? `${d.sealedFrom} 起，已经打开过` : ahead ? `${d.sealedFrom} 起，数据还没到` : `${d.sealedFrom} 起，没人看过`), d.intraday && row('日内', d.intraday === '1h' ? '有 1 小时和 4 小时 K 线' : '有 4 小时 K 线'));
      // A strategy pack brings what its strategy needs and names it itself; there the rest is not missing, just not asked for.
      const all = [...Object.entries(SOURCES).map(([k, [name, use]]) => ({ name, use, has: d.sources.includes(k) })), ...d.sources.filter(x => x.name).map(x => ({ ...x, has: true }))];
      const sources = h('ul.data-sources', all.filter(x => x.has || d.kind !== 'pack').map(({ name, use, has }) => h('li', { className: has ? '' : 'is-missing', title: has ? use : '缺数据。' + use }, icon(has ? 'check' : 'close', 13), h('b', name), h('small', use))));
      if (ctx.compact) { ctx.host.replaceChildren(h('div.data-card', h('h3', d.name, ' ', d.kind === 'demo' ? tag('模拟', 'sim') : tag(d.kind === 'pack' ? '策略包' : '本机行情', 'good')), facts, sources)); return; }
      ctx.host.replaceChildren(h('div.data-page',
        h('div.pane', h('h3', d.name, ' ', d.kind === 'demo' ? tag('模拟', 'sim') : tag(d.kind === 'pack' ? '来自策略包' : '本机行情', 'good')), facts,
          h('div.scroll.stack', !stopped && d.kind !== 'demo' ? h('p.note', '到最后一天没有一只股票停止交易，名单里很可能缺退市股，结果会偏好。') : null, d.intraday ? h('p.note', '日内时刻照文件原样显示，没有换算时区。') : null, q && q.files ? h('p.note', `读入 ${num(q.files - q.skipped.length, 0)} 个文件，跳过 ${q.skipped.length} 个；丢弃坏行 ${num(q.bad, 0)}，补正高低价 ${num(q.fixed, 0)}。${d.importedAt ? new Date(d.importedAt).toLocaleString('zh-CN') + ' 导入。' : ''}`) : null, d.notes.map(x => h('p.note', x)),
            q?.jumps && q.jumps.length + (q.sealedJumps || 0) ? h('details.data-jumps', h('summary', `隔夜涨跌超过 4 倍的有 ${q.jumps.length} 处，请核对`), q.sealedJumps ? h('p.note', `封存段里还有 ${q.sealedJumps} 处，开封后才列出。`) : null, h('ul', q.jumps.map(j => h('li', h('b', j.id), h('span.n', j.date), h('span.n', `${j.from} → ${j.to}`), h('small', { rise: '上涨过大，断开不用', split: '像拆股或大额分红，断开不用', crash: '当作真实暴跌，保留' }[j.kind]))))) : null)),
        h('div.pane', h('h3', '有哪些数据', d.kind !== 'pack' && h('small', '没有的一律写“缺数据”')), sources, h('h3', '策略能不能检验'), h('ul.data-families.scroll', d.strategies.filter(f => f.state !== 'other').map(f => h('li', { title: f.pack ? '来自策略包：' + f.pack : null }, h('span', `${f.id} ${f.name}`), tag(...STATE[f.state] || [f.state]))))),
        h('div.pane', h('h3', '封存段'), !d.sealedFrom ? h('p.note', '这份数据没有设置封存段。') : d.unsealed ? h('p.note', `${d.sealedFrom} 之后的部分已经打开过，理由在试验记录里。`) : ahead ? h('p.note', `${d.sealedFrom} 起封存。这份数据还没有到那一天，到了会自动封上。`) : [h('p.note', `${d.sealedFrom} 之后的行情已封存。所有模块最多看到 ${clock.dates[d.limit]}，参数定好之后再打开，只做最后一次检验。`), h('div', h('button.btn', { type: 'button', onclick: unseal }, icon('unlock', 14), '打开封存段…'))],
          h('h3', '导入本机行情'), h('p.note', '选一个文件夹，每只股票一个 csv、csv.gz 或 json 文件，文件名是代码，至少有时间、开高低收和成交量。日内数据会合成日线。文件只在这台电脑上读取，不会上传。'),
          field('文件夹路径', input('path', { placeholder: 'D:\\行情\\日线', spellcheck: 'false' })), h('div.data-two', field('名称', input('name', { placeholder: '我的行情', maxLength: 40 })), field('从哪天开始封存', input('sealedFrom', { type: 'date' }))), h('div', h('button.btn.cta', { type: 'button', disabled: !!job?.running, onclick: begin }, '开始导入')), bar)));
      progress();
    }
    draw(); if (!ctx.compact) void poll(); ctx.on('strategies', () => setTimeout(draw, 60)); return {};
  }
};
