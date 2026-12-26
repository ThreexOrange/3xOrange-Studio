// A made-up market for trying the studio without any data of your own.
//
// Every stock, date and number here is simulated. A stock follows the market, its sector, a slow
// drift of its own and noise; volume grows with the size of the move. A few names are listed late
// or delisted early. Nothing measured here says anything about real markets.
import { rng } from './math.mjs';
import { prepare } from './market.mjs';

const SECTORS = ['科技', '医药', '金融', '消费', '能源', '工业', '材料', '通信', '公用', '地产'];

export function demoCalendar(days, from = '2021-01-04') {
  const out = [], d = new Date(from + 'T00:00:00Z');
  while (out.length < days) { if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
// Daily returns with a drift that wanders around zero: long enough to follow, never announced.
function wander(R, T, { sd, drift, memory }) {
  const out = new Float64Array(T); let slow = 0;
  for (let d = 0; d < T; d++) { slow = memory * slow + Math.sqrt(1 - memory * memory) * R.normal(); out[d] = drift * slow + sd * R.normal(); }
  return out;
}

export function demoMarket({ seed = 20260109, days = 1130, each = 12 } = {}) {
  const R = rng(seed), dates = demoCalendar(days), T = days, sky = wander(R, T, { sd: 0.008, drift: 0.0008, memory: 0.985 }), symbols = [];
  for (const sector of SECTORS) {
    const wind = wander(R, T, { sd: 0.005, drift: 0.0006, memory: 0.98 });
    for (let k = 1; k <= each; k++) {
      const id = 'D' + String(symbols.length + 1).padStart(3, '0'), sigma = R.range(0.012, 0.034), beta = R.range(0.6, 1.4), own = wander(R, T, { sd: sigma, drift: sigma * 0.09, memory: 0.96 });
      const from = R.next() < 0.07 ? R.int(Math.floor(T * 0.5)) : 0, to = R.next() < 0.05 ? Math.floor(T * R.range(0.45, 0.95)) : T, usual = Math.exp(R.range(Math.log(4e5), Math.log(6e6))), rows = [];
      let price = Math.exp(R.range(Math.log(6), Math.log(90)));
      for (let d = 0; d < T; d++) {
        const move = 0.0002 + beta * sky[d] + wind[d] + own[d], open = price * Math.exp(move * 0.25 + R.normal() * sigma * 0.25), close = Math.max(0.5, price * Math.exp(move - sigma * sigma / 2));
        const high = Math.max(open, close) * Math.exp(Math.abs(R.normal()) * sigma * 0.5), low = Math.min(open, close) * Math.exp(-Math.abs(R.normal()) * sigma * 0.5), volume = usual * Math.exp(R.normal() * 0.35) * (1 + 0.5 * Math.min(5, Math.abs(move) / sigma));
        price = close;
        if (d < from || d >= to || d > from && R.next() < 0.0006) continue;      // now and then a listed stock misses a session
        const cents = x => Math.round(x * 100) / 100;
        rows.push({ day: d, o: cents(open), h: Math.max(cents(high), cents(open), cents(close)), l: Math.min(cents(low), cents(open), cents(close)), c: cents(close), v: Math.round(volume) });
      }
      const pick = key => Float64Array.from(rows, r => r[key]);
      symbols.push({ id, name: `${sector} ${String(k).padStart(2, '0')}`, sector, day: Int32Array.from(rows, r => r.day), o: pick('o'), h: pick('h'), l: pick('l'), c: pick('c'), v: pick('v') });
    }
  }
  return prepare({
    id: 'demo', name: '模拟市场', kind: 'demo', dates, symbols, sealedFrom: dates[Math.round(T * 0.84)], sources: ['K', 'W'],
    notes: ['股票、价格和成交量全部由程序随机生成。', '模拟里得到的命中率和收益只能用来检查软件，不能推到真实市场。']
  });
}
