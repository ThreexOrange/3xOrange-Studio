import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { candles, available, ratio, INTERVALS } from './candles.mjs';
import { createStrategies } from './strategies.mjs';
import { fail, rules, stockOf, watch } from './research.mjs';

const KEY = /^[\w:.\-/]{1,120}$/;
const round = x => Number(x.toPrecision(8));
// Nobody reads the ninth digit; without them an answer is half as long.
const brief = x => typeof x === 'number' ? Number.isInteger(x) ? x : Number.isFinite(x) ? Number(x.toPrecision(7)) : null : Array.isArray(x) ? x.map(brief) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, brief(v)])) : x;

export function createApi({ root, state, journal, datasets, overlays, engines, scripts, version }) {
  const strategies = createStrategies({ datasets, journal, state, engines, scripts });
  const modules = () => readdirSync(join(root, 'public', 'modules'), { withFileTypes: true }).filter(e => e.isDirectory() && existsSync(join(root, 'public', 'modules', e.name, 'index.js'))).map(e => ({ id: e.name, css: existsSync(join(root, 'public', 'modules', e.name, 'style.css')) }));
  const describe = market => ({
    id: market.id, name: market.name, kind: market.kind, dates: market.dates, symbols: market.symbols.map(s => ({ id: s.id, name: s.name, sector: s.sector || null, from: s.day[0], to: Math.min(s.day.at(-1), datasets.limit(market)) })),
    sealedFrom: market.sealedFrom || null, unsealed: datasets.unsealed(market.id), limit: datasets.limit(market), sources: market.sources || [], notes: market.notes || [], quality: datasets.quality(market), intraday: market.intraday || null, importedAt: market.importedAt || null,
    strategies: strategies.list(market), scripts: scripts.list(), start: market.start || null, first: market.first || null, note: market.note || null
  });
  const here = q => { const market = datasets.current(); return { market, day: datasets.dayOf(market, q.get('day')) }; };
  const bars = (market, symbol, interval, day, options) => {
    const [a, b] = String(symbol).split('/'), left = stockOf(market, a);
    const list = candles(market, left, interval, day, options);
    return b ? ratio(list, candles(market, stockOf(market, b), interval, day, options)) : list;
  };
  const shown = id => `script:${id}:inputs`;
  // A strategy written here starts anew where the history of a stock was cut, on the chart as in its record.
  function drawn(market, id, symbol, interval, day) {
    const s = stockOf(market, String(symbol).split('/')[0]), k = strategies.lastBar(market, s.id, day), from = k > 0 ? Date.parse(market.dates[s.day[s.start[k]]] + 'T00:00:00Z') / 1000 : 0, list = bars(market, symbol, interval, day, { limit: Infinity });
    return scripts.draw(id, list.filter(b => b.time >= from), { params: scripts.kind(id) === 'strategy' ? strategies.settingsOn(market, id, day) : state.get(shown(id)), switches: state.get(shown(id)) });
  }
  const some = q => String(q.get('ids') || '').split(',').filter(id => strategies.has(id)).slice(0, 40);
  const pocket = q => ({ risk: q.get('risk') ?? undefined, weight: q.get('weight') ?? undefined, gross: q.get('gross') ?? undefined, start: q.get('start') ?? undefined, fall: q.get('fall') ?? undefined, days: q.get('days') ?? undefined });
  const given = q => Object.fromEntries(Object.entries(pocket(q)).filter(([, v]) => v !== undefined).map(([k, v]) => [k, +v]));

  const get = {
    ping: () => ({ app: '3xorange-studio', version }),
    boot: () => ({ app: '3xorange-studio', version, state: state.all(), modules: modules(), datasets: datasets.list(), dataset: describe(datasets.current()), overlays: [...overlays.values()].map(({ id, zh, en, pack }) => ({ id, zh, en, pack })) }),
    dataset: () => ({ datasets: datasets.list(), dataset: describe(datasets.current()) }),
    candles(q) {
      const { market, day } = here(q), symbol = q.get('symbol'), interval = INTERVALS.includes(q.get('interval')) ? q.get('interval') : '1d', [a, b] = String(symbol).split('/'), s = stockOf(market, a);
      const list = bars(market, symbol, interval, day), other = b && stockOf(market, b);
      return { symbol, name: other ? `${s.name} ÷ ${other.name}` : s.name, interval, intervals: available(market, s).filter(i => !other || available(market, other).includes(i)), day, date: market.dates[day], ratio: !!other, bars: list.filter(x => !(x.time < +q.get('since'))).map(x => [x.time, round(x.open), round(x.high), round(x.low), round(x.close), Math.round(x.volume), ...(x.net === undefined ? [] : [Math.round(x.net)])]), all: list.length, open: list.length ? !list.at(-1).closed : false };
    },
    overlay(q) {
      const { market, day } = here(q), overlay = overlays.get(q.get('id'));
      if (!overlay) throw fail('没有安装这个策略包', 404);
      const interval = INTERVALS.includes(q.get('interval')) ? q.get('interval') : '1d', symbol = q.get('symbol');
      return overlay.run(bars(market, symbol, interval, day), { ...Object.fromEntries(q), volume: !String(symbol).includes('/') });
    },
    watch(q) { const { market, day } = here(q); return { day, rows: watch(market, day) }; },
    strategies() { const market = datasets.current(); return { list: strategies.list(market), scripts: scripts.list() }; },
    briefs(q) { const { market, day } = here(q); return { day, rows: some(q).map(id => strategies.brief(market, id, day)) }; },
    strategy(q) { const { market, day } = here(q); return strategies.get(market, q.get('id'), day); },
    // What the strategies on a chart have to say about its stock, and who else triggered that day.
    signals(q) { const { market, day } = here(q); return { day, strategies: strategies.marks(market, some(q), String(q.get('symbol')).split('/')[0], day) }; },
    cases(q) { const { market, day } = here(q); return strategies.cases(market, q.get('id'), day, { kind: q.get('kind') || undefined, symbol: q.get('symbol') || undefined, limit: +q.get('limit') || 200 }); },
    next(q) { const { market, day } = here(q), found = strategies.next(market, some(q), day, { symbol: q.get('symbol') || undefined, way: q.get('way') === '-1' ? -1 : 1 }); return { found: found && { ...found, date: market.dates[found.day] } }; },
    report(q) { const { market, day } = here(q); return brief(strategies.report(market, q.get('id'), day, given(q))); },
    'report/trades'(q) { const { market, day } = here(q); return brief({ total: 0, ...strategies.trades(market, q.get('id'), day, pocket(q)) }); },
    ruin(q) { const { market, day } = here(q); return brief(strategies.ruin(market, q.get('id'), day, given(q))); },
    scripts: () => ({ list: scripts.list() }),
    script: q => q.get('old') ? scripts.was(q.get('id'), q.get('old')) : scripts.get(q.get('id')),
    'script/draw'(q) { const { market, day } = here(q); return drawn(market, q.get('id'), q.get('symbol'), INTERVALS.includes(q.get('interval')) ? q.get('interval') : '1d', day); },
    journal: q => ({ rules: rules(), entries: journal.list(q.get('type') || undefined).slice(-1000).reverse() }),
    import: () => ({ job: datasets.job() })
  };

  const post = {
    state({ key, value }) { if (!KEY.test(key || '')) throw fail('键名不合法'); state.set(key, value); return { ok: true }; },
    dataset({ id }) { if (!datasets.get(id)) { const wait = datasets.waiting(id); throw wait ? fail(`还在准备：${wait.text}，好了会提示`, 409) : fail('没有这个数据集', 404); } state.set('dataset', id); return get.dataset(); },
    'strategy/run': ({ id }) => strategies.run(datasets.current(), id),
    'strategy/save': ({ id, ...body }) => strategies.save(datasets.current(), id, body),
    'strategy/remove': ({ id, name }) => strategies.remove(datasets.current(), id, name),
    // Saving also tries the code on the stock being looked at, and hands back the new list of strategies.
    'script/save'({ id, code, symbol, day }) {
      const market = datasets.current(), x = scripts.save({ id, code }); let test = null;
      if (!x.problem && !market.only && market.byId.has(String(symbol).split('/')[0])) try { const { signals, logs, problem, line } = drawn(market, x.id, symbol, '1d', datasets.dayOf(market, day)); test = { symbol, signals, logs, problem, line }; } catch (error) { if (!error.status) throw error; }
      return { script: x, test, list: strategies.list(market), scripts: scripts.list() };
    },
    'script/remove'({ id }) { scripts.remove(id); state.set(shown(id), null); return get.strategies(); },
    // Withdrawing keeps the original line and adds the reason, so failures stay on record.
    void({ id, reason }) {
      const entry = journal.get(id), why = String(reason || '').trim();
      if (!entry || entry.type === 'void') throw fail('没有这条记录', 404);
      if (!why) throw fail('请写明作废理由');
      if (journal.list('void').some(e => e.target === id)) throw fail('这条记录已经作废', 409);
      return journal.add('void', { target: id, reason: why.slice(0, 400) });
    },
    note({ target, text }) { if (!journal.get(target)) throw fail('没有这条记录', 404); return journal.add('note', { target, text: String(text || '').slice(0, 1000) }); },
    unseal({ reason }) {
      const market = datasets.current(), why = String(reason || '').trim();
      if (!market.sealedFrom) throw fail('这个数据集没有封存段');
      if (why.length < 4) throw fail('请写明开封理由');
      if (datasets.unsealed(market.id)) throw fail('已经开封过了', 409);
      journal.add('unseal', { dataset: market.id, datasetName: market.name, sealedFrom: market.sealedFrom, reason: why.slice(0, 400), before: strategies.tried(market.id) });
      return get.dataset();
    },
    import: body => ({ job: datasets.startImport(body) })
  };

  return async (method, name, query, body) => {
    const table = method === 'GET' ? get : method === 'POST' ? post : null, handler = table && Object.hasOwn(table, name) ? table[name] : null;
    if (!handler) throw fail('没有这个接口', 404);
    return handler(method === 'GET' ? query : body || {});
  };
}
