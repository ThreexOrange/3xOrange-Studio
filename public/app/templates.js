// Where a new indicator or strategy may start from.
export const TEMPLATES = [
  { id: 'lines', kind: 'indicator', name: '均线', note: '两条均线，交叉处做标记', code: `indicator('名称');

const fast = ta.ema(close, input.number('fast', '快线', 20, { min: 2, max: 400 }));
const slow = ta.ema(close, input.number('slow', '慢线', 50, { min: 2, max: 400 }));
plot(fast, '快线', { color: '#f23645' });
plot(slow, '慢线', { color: '#2962ff' });

const up = ta.crossover(fast, slow), down = ta.crossunder(fast, slow);
each(i => {
  if (up[i]) { mark(i, '上穿', { side: 'below', color: '#128c52' }); alert(i, '快线上穿慢线'); }
  if (down[i]) mark(i, '下穿', { side: 'above', color: '#ce3737' });
});
` },
  { id: 'pane', kind: 'indicator', name: '副图指标', note: '在 K 线下面单独画一栏', code: `indicator('名称');

const length = input.number('length', '长度', 14, { min: 2, max: 200 });
plot(ta.rsi(close, length), 'RSI', { color: '#7e57c2', width: 2, pane: true });
` },
  { id: 'range', kind: 'indicator', name: '区间和气泡', note: '画出最近的高低区间，气泡放在 K 线右边', code: `indicator('名称');

const length = input.number('length', '看多少根', 20, { min: 5, max: 250 });
const top = ta.highest(high, length), bottom = ta.lowest(low, length);
const from = Math.max(0, last - length + 1);

box(from, top[last], last, bottom[last], { color: '#2962ff14' });
label(last, top[last], '上沿 ' + price(top[last]), { side: 'right', color: '#ce3737' });
label(last, bottom[last], '下沿 ' + price(bottom[last]), { side: 'right', color: '#128c52' });
` },
  { id: 'cross', kind: 'strategy', name: '均线交叉', note: '快线上穿慢线买，下穿时卖', code: `strategy('名称', { idea: '快均线上穿慢均线以后，趋势会不会继续？' });

const fastLength = input.number('fast', '快线', 20, { min: 2, max: 200 });
const slowLength = input.number('slow', '慢线', 50, { min: 5, max: 400 });

const fast = ta.ema(close, fastLength), slow = ta.ema(close, slowLength);
plot(fast, '快线', { color: '#f23645' });
plot(slow, '慢线', { color: '#2962ff' });

const up = ta.crossover(fast, slow), down = ta.crossunder(fast, slow);
each(i => {
  if (up[i]) { long(i, { text: '上穿' }); mark(i, '买', { side: 'below', color: '#128c52' }); }
  if (down[i]) { flat(i, '下穿'); mark(i, '卖', { side: 'above', color: '#ce3737' }); }
});
` },
  { id: 'breakout', kind: 'strategy', name: '突破加止损', note: '创新高买，用 ATR 定止损，赚两倍风险就走', code: `strategy('名称', { idea: '放量创新高以后，能不能先涨到两倍风险？' });

const days = input.number('days', '看多少根的高点', 55, { min: 10, max: 250 });
const power = input.number('volume', '成交量是平时的', 1.5, { min: 0.5, max: 5, step: 0.1, unit: '倍' });
const risk = input.number('risk', '止损距离', 2, { min: 0.5, max: 6, step: 0.5, unit: 'ATR' });
const showLine = input.switch('line', '画出前高');

const top = ta.highest(high, days), usual = ta.sma(volume, 50), atr = ta.atr(14);
const before = top.map((x, i) => i ? top[i - 1] : na);          // 不含当天
if (showLine) plot(before, '前高', { color: '#cd8419' });

each(i => {
  if (close[i] > before[i] && close[i - 1] <= before[i - 1] && volume[i] > power * usual[i]) {
    long(i, { stop: close[i] - risk * atr[i], rr: 2, text: '放量新高' });
    mark(i, '突破', { side: 'below', color: '#128c52' });
  }
});
` },
  { id: 'empty', kind: 'strategy', name: '空白', note: '只有名称和一个循环', code: `strategy('名称', { idea: '这个策略想回答什么问题？' });

// close、open、high、low、volume 是这只股票从最早到最近的每一根 K 线。
// i 是第几根，close[i] 是这一根的收盘价，close[i - 1] 是上一根。
each(i => {
  // if (条件) long(i, { stop: 止损价, rr: 2, text: '为什么买' });
});
` }
];
