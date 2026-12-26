import { h, menu, menuAt, modal, segmented, tag, toast } from '/app/ui.js';
import { paramText, run } from '/app/signals.js';

const KINDS = { version: '试验', 'version-removed': '删除版本', unseal: '开封' };
export default {
  title: '试验记录', group: '记录', order: 1, icon: 'book', words: /登记|记录|试验|重验/, desc: '每算一个策略版本、每次开封都记一笔，好坏都留下，只能作废不能删',
  min: { w: 220, h: 130 }, want: { w: 380, h: 280 }, body: 'flush', defaults: { type: 'all', here: true },
  mount(ctx) {
    const set = ctx.settings, { studio, link } = ctx; let data = null;
    const type = segmented([{ value: 'all', label: '全部' }, { value: 'version', label: '试验' }, { value: 'unseal', label: '开封' }], set.type, x => { ctx.save({ type: x }); draw(); }, '记录类型'); if (!ctx.compact) ctx.slot.append(h('span.push'), type);
    const live = ctx.live({ on: ['journal'], load: () => ctx.api.get('journal'), render(d) { data = d; draw(); } });
    const strategy = id => studio.dataset.strategies.find(s => s.id === id);
    const params = e => { const p = strategy(e.strategy)?.params || []; return [...Object.entries(e.spec?.params || {}).map(([k, v]) => { const q = p.find(x => x.id === k); return q ? `${q.name} ${paramText(q, v)}` : `${k} ${v}`; }), e.spec?.every ? `每 ${e.spec.every} 天重新训练` : ''].filter(Boolean).join('，'); };
    async function ask(title, label, act) {
      const input = h('textarea', { rows: 3, maxLength: 400, autofocus: true, 'aria-label': label });
      await modal(title, [h('p.note', label), input], { actions: [{ label: '取消', value: null }, { label: '记下', main: true, async run() { if (!input.value.trim()) { input.focus(); return undefined; } try { await act(input.value.trim()); ctx.notice.send('journal'); return true; } catch (error) { toast(error.message, { kind: 'bad' }); return undefined; } } }] });
    }
    const items = (e, gone) => [{ label: '加备注…', icon: 'edit', run: () => ask('加一条备注', '备注会按时间排在这条记录后面。', text => ctx.api.post('note', { target: e.id, text })) }, { label: '作废…', icon: 'close', danger: true, disabled: !!gone, run: () => ask('作废这条记录', '写明为什么作废。原来的结果会保留，旁边标注作废理由。', reason => ctx.api.post('void', { id: e.id, reason })) }];
    const result = e => e.type === 'version' ? `触发 ${e.outcome.triggers} 次，成交 ${e.outcome.trades} 笔` : e.type === 'version-removed' ? '版本从策略里拿掉了，算过的结果还在上面' : `${e.sealedFrom} 之后开封，开封前试过 ${e.before} 次。理由：${e.reason}`;
    async function go(e) { if (e.dataset !== studio.dataset.id || !strategy(e.strategy)) return; if (await run(e.strategy)) link.set('strategy', e.strategy); }
    function draw() {
      const { entries, rules } = data, voided = new Map(entries.filter(e => e.type === 'void').map(e => [e.target, e.reason])), notes = Map.groupBy(entries.filter(e => e.type === 'note'), e => e.target);
      const list = entries.filter(e => KINDS[e.type] && (set.type === 'all' || e.type === set.type) && (!set.here || e.dataset === studio.dataset.id)), tried = new Set(list.filter(e => e.type === 'version').map(e => e.run)).size, keep = ctx.host.scrollTop;
      if (!list.length) { ctx.host.replaceChildren(h('div.empty', h('p', '还没有记录。每算一个策略版本，这里就多一行，好坏都留下。'))); return; }
      ctx.host.replaceChildren(h('p.registry-sum', set.here ? `在“${studio.dataset.name}”上试过 ${tried} 种设定。试得越多，最好的那个越可能只是运气。` : `所有数据集一共试过 ${tried} 种设定。`), h('ul.registry', list.map(e => {
        const gone = voided.get(e.id), mine = e.dataset === studio.dataset.id && strategy(e.strategy), stale = e.type === 'version' && rules[e.strategy] && e.rules !== rules[e.strategy], own = notes.get(e.id) || [];
        return h('li', { className: gone ? 'is-void' : '', 'aria-current': mine && e.strategy === link.get('strategy') ? 'true' : null, oncontextmenu: ev => menuAt(ev, items(e, gone)) }, h('button', { type: 'button', disabled: !mine, title: mine ? '切换到这个策略' : null, onclick: () => void go(e) },
          h('span.registry-head', h('b', e.strategy ? `${e.strategy} ${e.strategyName || strategy(e.strategy)?.name || ''} ${e.name}` : KINDS[e.type]), e.type === 'version-removed' ? tag('已删除') : '', e.simulated ? tag('模拟', 'sim') : '', gone ? tag('已作废', 'bad', gone) : '', stale ? tag('规则改过', 'warn', '登记之后计算规则改过，现在打开会按新规则重算') : '', h('time.n', { title: new Date(e.at).toLocaleString('zh-CN') }, new Date(e.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }))),
          h('span.registry-result', result(e)), !ctx.compact && [e.note && h('small', e.note), params(e) && h('small', params(e)), e.period && h('small', `${set.here ? '' : e.datasetName + '，'}${e.period.join(' 至 ')}`)], gone && h('small', '作废理由：' + gone), [...own].reverse().map(x => h('small', '备注：' + x.text))),
          h('button.icon-btn.small', { type: 'button', title: '更多', 'aria-label': '记录操作', onclick: ev => menu(ev.currentTarget, items(e, gone), { align: 'right' }) }, '⋯'));
      }))); ctx.host.scrollTop = keep;
    }
    ctx.on('strategy', () => data && draw());
    return { menu: () => [{ label: '只看当前数据集', checked: set.here, run: () => { ctx.save({ here: !set.here }); draw(); } }] };
  }
};
