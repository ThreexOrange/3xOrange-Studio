import { h, segmented } from '/app/ui.js';

const TEMPLATE = '假设：\n\n当时能看到的证据：\n\n判断失效的条件：\n\n还不知道的：\n';
export default {
  title: '笔记', group: '研究', order: 3, icon: 'edit', words: /笔记|想法/, desc: '记研究想法。可以固定一页，也可以跟着股票自动换页',
  min: { w: 180, h: 110 }, want: { w: 320, h: 240 }, body: 'fixed', defaults: { mode: 'free' },
  mount(ctx) {
    const { store, studio } = ctx, area = h('textarea.notes', { 'aria-label': '笔记内容', placeholder: '想到什么写什么。内容只保存在这台电脑上。' }), when = h('span.muted');
    const key = () => ctx.settings.mode === 'free' ? 'note:' + ctx.id : `note:${studio.dataset.id}:${String(ctx.link.get('symbol')).split('/')[0]}`;
    let at = key(), mine = false;
    const head = text => { when.textContent = [ctx.settings.mode === 'symbol' && at.split(':').pop(), text].filter(Boolean).join(' · '); };
    const show = () => { at = key(); const note = store.get(at); area.value = note?.text || ''; head(note && new Date(note.at).toLocaleDateString('sv') + ' 改过'); };
    area.oninput = () => { const text = area.value; store.set(at, text ? { text, at: new Date().toISOString() } : null); head('已保存'); mine = true; ctx.notice.send('note', at); mine = false; };
    ctx.slot.append(when, h('span.push'), segmented([{ value: 'free', label: '固定一页' }, { value: 'symbol', label: '跟着股票' }], ctx.settings.mode, mode => { ctx.save({ mode }); show(); }, '换页方式'));
    ctx.host.append(area); ctx.on('symbol', () => ctx.settings.mode === 'symbol' && show()); show();
    // The same page can be open twice, here or in another window.
    ctx.cleanup(ctx.notice.on('note', key => key === at && !mine && show()));
    return { menu: () => [{ label: '插入研究模板', run: () => { area.value += (area.value ? '\n' : '') + TEMPLATE; area.oninput(); area.focus(); } }] };
  }
};
