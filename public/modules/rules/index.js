import { h, number, segmented, select, toast } from '/app/ui.js';
import { goalText } from '/app/signals.js';
import { withStrategy } from '/app/research.js';

const AIM = [{ value: 'strict', label: '少误报', title: '训练时更看重命中率' }, { value: 'even', label: '均衡', title: '命中率和抓到的比例一样重要' }, { value: 'wide', label: '少漏报', title: '训练时更看重抓到的比例' }];
const EVERY = { 0: '不训练，参数固定', 21: '每个月', 63: '每个季度', 126: '每半年', 252: '每年' };

export default {
  title: '规则', group: '策略', order: 4, icon: 'sliders', words: /规则|参数/, desc: '改参数、目标、退出方式和训练间隔，保存成新版本，再用盲测对比新旧',
  min: { w: 220, h: 170 }, want: { w: 320, h: 380 }, defaults: {},
  mount(ctx) {
    let form = null, at = '';                                         // what is being edited survives a replay step
    withStrategy(ctx, { on: [], load: id => ctx.api.get('strategy', { id, day: ctx.clock.date }), render });
    function render(d) {
      const v = d.versions[d.versions.length - 1], sign = d.id + v.name; if (at !== sign) { at = sign; form = { params: { ...v.params }, goal: { ...v.goal }, exit: v.exit, every: v.every, aim: v.aim, from: 'all', note: '' }; }
      const ready = () => { const same = JSON.stringify([form.params, form.goal, form.exit, form.every, form.aim]) === JSON.stringify([v.params, v.goal, v.exit, v.every, v.aim]); save.disabled = same || !form.note.trim(); hint.textContent = same ? `现在和 ${v.name} 一样，改一处就能另存一版。` : form.note.trim() ? '' : '写一句改了什么、为什么。'; };
      const line = (p, box) => h('label.rule', h('span', p.name, p.note && h('small', p.note)), p.options ? select(p.options.map((label, i) => ({ value: i, label })), box[p.id], x => { box[p.id] = Number(x); ready(); }, { 'aria-label': p.name }) : number(box[p.id], { min: p.min, max: p.max, step: p.step, unit: p.unit, label: p.name, onchange: x => { box[p.id] = x; ready(); } }));
      const note = h('textarea', { rows: 2, maxLength: 300, value: form.note, placeholder: '例如：量能提高到 2 倍，之前误报太多', 'aria-label': '改动说明', oninput: () => { form.note = note.value; ready(); } }), hint = h('small.muted'), save = h('button.btn.cta', { type: 'button', onclick: () => store(d, v) }, '保存为新版本');
      ctx.host.replaceChildren(h('div.rules',
        h('section', d.idea && h('p.note', d.idea), d.params.length ? [h('h3', '触发条件'), d.params.map(p => line(p, form.params))] : ''),
        h('section', h('h3', '怎样算对'), h('p.note', goalText(form.goal, d.legend)), d.goal.map(p => line(p, form.goal)),
        d.exits && [h('h3', '退出'), h('label.rule', select(d.exits.map(e => ({ value: e.id, label: e.name })), form.exit, x => { form.exit = x; ready(); }, { 'aria-label': '退出方式' }))],
        d.cycles.length > 1 && [h('h3', '自动训练'), h('label.rule', h('span', '重选参数'), select(d.cycles.map(x => ({ value: x, label: EVERY[x] || `每 ${x} 天` })), form.every, x => { form.every = Number(x); aims.hidden = !form.every; ready(); }, { 'aria-label': '训练间隔' }))],
        d.cycles.length > 1 && aimRow()),
        h('section', h('h3', '保存'), h('label.rule', h('span', '从哪天起用'), select([{ value: 'all', label: '全部历史' }, { value: 'now', label: ctx.clock.latest ? '今天以后' : `${ctx.clock.date} 起` }], form.from, x => { form.from = x; }, { 'aria-label': '起用日' })), note, h('div.row', save, hint))));
      ready();
    }
    let aims; const aimRow = () => aims = h('div.rule', { hidden: !form.every }, h('span', '更看重'), segmented(AIM, form.aim, x => { form.aim = x; }, '训练更看重什么'));
    async function store(d) {
      try {
        const { name } = await ctx.api.post('strategy/save', { id: d.id, params: form.params, goal: form.goal, exit: form.exit, every: form.every, aim: form.aim, note: form.note, from: form.from === 'now' ? ctx.clock.date : null });
        at = ''; ctx.notice.send('strategies'); ctx.notice.send('journal'); toast(`${d.id} ${name} 已保存，图和报告都换成它了`);
      } catch (error) { toast(error.message, { kind: 'bad' }); }
    }
    return {};
  }
};
