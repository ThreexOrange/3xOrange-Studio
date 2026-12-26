# 私有策略包

放在这里的文件夹不会进入版本库（见上一层的 `.gitignore`）。3xOrange Studio 启动时加载每个 `private/<名字>/index.mjs`，改完要重新启动。没有策略包，其他功能照常。

指标，以及只看单只股票的策略，直接在软件的“代码编辑器”里写更省事，不用重新启动。这里适合要在股票之间排名、自己管仓位、要用价格以外的数据，或者带着自己行情的策略。

代码只在本机服务里运行，网页拿到的只有计算结果。

一个策略包可以带三样东西，都可以不写：

- `strategies`：策略。和内置的策略放在同一个列表里，加到图上、回放、报告、版本、逐笔、试验记录都一样能用。
- `overlays`：图上的叠加。只要给出线和标记，不用写画图代码。
- `markets`：一份自己准备的行情，可以每天变长。

下面三段例子各存成一个 `index.mjs` 就能跑。自动测试会照着它们运行，所以和当前版本是对得上的。

## 例子一：判断单只股票的策略，加一个叠加

```js
export default {
  name: '我的策略',
  strategies: [{
    id: 'P01', name: '放量突破', idea: '波动收窄之后放量站上 20 日高点，后面会不会继续涨？',
    needs: 'K',
    params: [
      { id: 'volume', name: '当日量能', value: 2, min: 1, max: 6, step: 0.5, unit: '倍' },
      { id: 'calm', name: '短期 ÷ 长期波动', value: 0.9, min: 0.4, max: 1.4, step: 0.1, unit: '以下' }
    ],
    // 每只股票调用一次，返回一个函数，回答“第 t 根日线收盘后，信号出不出现”。
    test: ({ s, f, params }) => t => s.c[t] > f.hi20[t] && f.rv[t] >= params.volume && f.volRatio[t - 1] < params.calm
  }],
  overlays: [{
    id: 'my-average', zh: '20 期均线', en: '20-bar average',
    run: candles => ({
      lines: [{ name: 'MA20', color: '#42a5f5', points: candles.slice(19).map((c, i) => ({ time: c.time, price: candles.slice(i, i + 20).reduce((sum, x) => sum + x.close, 0) / 20 })) }],
      marks: candles.filter((c, i) => i > 0 && c.volume > 4 * candles[i - 1].volume).map(c => ({ time: c.time, side: 'note', text: '放量' }))
    })
  }]
};
```

这种写法最省事：命中、漏报、滚动训练、几种卖法、资金曲线都由软件算。

`test` 收到三样东西：

- `s`：这只股票的日线。`s.o s.h s.l s.c s.v` 是开高低收和成交量，`s.day[t]` 是第几个交易日。
- `f`：算好的特征，用到才计算。常用的有：
  - 涨跌：`ret`、`ret5`、`ret10`、`ret20`
  - 均线和波动：`sma20`、`sma50`、`atr20`、`sd10`、`sd60`、`volRatio`（10 日波动 ÷ 60 日波动）
  - 之前的高低点，不含当天：`hi20`、`hi60`、`lo20`
  - 成交额：`dv20`、`dv60`、`rv`（当日 ÷ 之前 60 日平均）、`rv5`
  - 其余见 [core/market.mjs](../core/market.mjs)
- `index`：等权指数，`index.level[s.day[t]]`、`index.ret20[s.day[t]]`。

信号在第 t 天收盘后出现，第二天开盘成交。前 120 根日线、股价低于 1、日均成交额低于 50 万，以及上一个信号之后 20 根以内，都不会产生信号。返回的函数里不要保存状态，它不会按顺序逐日调用。

## 例子二：自己安排全部股票的策略

要在股票之间排名、多空都做，或者自己管仓位，就写 `run`，一次处理整个市场。

```js
export default {
  name: '我的轮动',
  strategies: [{
    id: 'P02', name: '每周买最强', needs: 'K', idea: '每周买过去 60 天涨得最多的几只，拿一个月，能不能跑赢？',
    params: [{ id: 'top', name: '每次买', value: 3, min: 1, max: 20, step: 1, unit: '只' }],
    versions: [{ name: 'v1', note: '每周买 3 只' }, { name: 'v2', params: { top: 5 }, note: '多买两只，看是不是运气' }],
    run({ market, version, toDay, kit }) {
      const signals = [], trades = [], until = new Map();
      for (let day = 120; day <= toDay; day += 5) {
        const gain = ({ s, t }) => s.c[t] / s.c[t - 60] - 1;
        const rows = market.symbols.map(s => ({ s, t: kit.barAt(s, day, 0) })).filter(({ s, t }) => t >= 60 && s.c[t] >= 1 && !(until.get(s.id) >= day));
        for (const { s, t } of rows.sort((a, b) => gain(b) - gain(a)).slice(0, version.params.top)) {
          signals.push({ s, t, day }); until.set(s.id, day + 21);
          const buy = t + 1, sell = t + 22;                       // 收盘后决定，第二天开盘才成交
          if (!(s.day[buy] <= toDay)) continue;
          trades.push({ id: s.id, signal: day, entryDay: s.day[buy], entry: s.o[buy] * 1.002, ...(s.day[sell] <= toDay && { exitDay: s.day[sell], exit: s.o[sell] * 0.998, reason: '拿满一个月' }) });
        }
      }
      return { signals, trades };
    }
  }]
};
```

`run` 收到：

| 名称 | 内容 |
| --- | --- |
| `market` | `dates` 全部交易日，`symbols` 全部股票（字段同上面的 `s`），`byId` 按代码查 |
| `version` | 这个版本的 `params`、`goal`、`exit` |
| `toDay` | 只能用到第几个交易日，之后的一概不能读 |
| `fromDay`、`start`、`close` | 只有自己管钱的策略要用，见下 |
| `kit` | `barAt(s, day, 最多隔几天)` 当天或之前最近的一根；`marketIndex(market)` 等权指数；`rises(s, goal, { lastDay })` 真实出现过的上涨；`outcome(s, t, goal, { lastDay })` 信号之后有没有达到目标 |

返回：

| 名称 | 内容 |
| --- | --- |
| `signals` | `{ s, t, day, tag }`。有没有达到目标由软件按“怎样算对”去判断 |
| `trades` | `{ id, signal, entryDay, entry, exitDay, exit, reason }`，做空加 `side: -1`。没写 `exitDay` 的算还拿着；股票已经停止交易的，按最后价结算。用止损控制风险的再加 `risk`（每股风险）和 `r` |
| `busy` | 还没算好就只返回 `{ busy: { text, share } }`，界面显示进度。算好后调用 `tell('strategy')`（例子三里 `open` 收到的那个），界面会再问一次 |

想自己定义“怎样算对”，就不返回 `signals`，改为返回：

- `triggers`：`{ id, t, day, side, hit, known, tag, note }`。`hit` 是对、错，还不知道写 `null`；`known` 是第几个交易日知道的，不知道写 `Infinity`。
- `moves`：真实发生过的行情，`{ id, t, day, end, known, side }`，用来数漏报。
- `goal` 和 `legend`：`goal` 列出可调的数字，`legend: { goal, miss, train }` 是界面上解释它们的话，`{名称}` 会换成数字。

还可以带上：

- `rounds`：每轮训练，`{ n, day, params, note, score, before }`，出现在“版本”里。
- `explain(x)`：返回 `{ tag, note }`，解释一个信号，鼠标停在标记上时才调用。
- `skill(day)`：返回 `{ n, right, base, auc }`，截至这一天猜对多少、什么都不看能猜对多少。
- `book`：自己管钱时的账户，`{ start, days, equity, balance, gross, book }`，每天一个数，`book` 是带 `profit` 的交易。这时换版本要接着上一版的钱往下跑，所以要照 `fromDay`、`toDay`、`start` 只算这一段；`close` 为真时最后一天全部卖出。

## 策略的其他字段

| 字段 | 含义 |
| --- | --- |
| `id` | 编号，大写字母开头，2 至 8 位，例如 `P01`。不能和已有的重复 |
| `name`、`idea` | 名称，以及这个策略想回答的问题 |
| `needs` | 需要哪种数据：`K` 价格和成交（默认）、`W` 行业。例子一这种写法会自动检查，缺了就显示“缺数据”；例子二这种要自己写 `available(market)`，返回 `'ready'` 或 `'missing'` |
| `proxy` | 写 `true` 会标出“近似” |
| `params` | 可调的数字：`id`、`name`、`value`、`min`、`max`、`step` 必填，`unit`、`note` 可选。只有几个选项的写 `options: ['甲', '乙']`，数值就是第几个 |

例子二这种写法还可以加：`exits`（几种卖法，`{ id, name, note }`，`run` 里用 `version.exit` 区分）、`versions`（一开始就有的版本，`{ name, params, exit, note }`）、`near`（提前几根算“赶上了”，默认 5）、`money`（`{ start, maxWeight }`，本金和单只上限）。

## 只能用当时已经有的数据

每个版本第一次计算时，软件会把后面的行情拿掉，再问一遍；答案不一样，就拒绝计算，也不登记。例子一这种写法抽查几十个地方，例子二这种只抽查前后两半里信号最多的那两天。这不能代替自己检查。

## 例子三：自己的行情

```js
const walk = (seed, n) => { let x = seed, price = 20; return Array.from({ length: n }, () => { x = x * 16807 % 2147483647; return price *= 1 + (x / 2147483647 - 0.49) * 0.06; }); };
function build() {                                                // 换成读自己的文件
  const dates = []; for (let d = Date.UTC(2020, 0, 1); dates.length < 400; d += 864e5) if (new Date(d).getUTCDay() % 6) dates.push(new Date(d).toISOString().slice(0, 10));
  const symbols = ['AAA', 'BBB', 'CCC'].map((id, k) => { const c = Float64Array.from(walk(k + 7, dates.length)); return { id, name: id + ' 示例', day: Int32Array.from(dates.keys()), o: c.map((x, t) => t ? c[t - 1] : x), h: c.map((x, t) => Math.max(x, c[t - 1] || x) * 1.01), l: c.map((x, t) => Math.min(x, c[t - 1] || x) * 0.99), c, v: c.map(() => 1e6) }; });
  return { id: 'my-market', name: '我的行情', kind: 'pack', version: 1, dates, symbols, sources: ['K'], notes: ['价格是随便编的'] };
}
export default {
  name: '我的行情',
  markets: [{
    id: 'my-market', name: '我的行情', note: '三只编出来的股票',
    available: ({ cache }) => true,                               // cache 是给这份行情存中间结果的文件夹
    open({ cache, tell }) {
      let market = null, busy = { text: '正在读数据', share: 0 };
      setTimeout(() => { market = build(); busy = null; tell('market', { ready: true }); }, 50);
      return { market: () => market, busy: () => busy, close() {} };
    }
  }]
};
```

`market()` 在准备好之前返回 `null`。行情变长时换一个新的对象，再 `tell('dataset', { days })`，正在看最后一天的窗口会跟着往前走。耗时的整理放到 worker 里，别卡住界面；进度用 `tell('market', { busy: { text, share } })`，失败用 `tell('market', { failed: '原因' })`。

行情对象还可以写：

| 字段 | 含义 |
| --- | --- |
| `version` | 数据变了就换一个数。同一个版本的策略在新数据上算另一次试验 |
| `sealedFrom` | 从哪天起封存 |
| `only: ['P02']` | 只给这几个策略用，其他模块会说明原因 |
| `open: true` | 数据本来就是一天一天算出来的盲测，不需要先按“运行” |
| `start`、`first` | 默认显示哪只股票、哪个策略 |
| `note`、`notes`、`sources`、`quality` | “数据”模块里显示的说明 |
| `focus(day, n)` | 股票很多时，列表先显示哪些 |

股票对象除了开高低收量，还可以带 `net`（每日净主动买卖），图上会多一栏柱子。`day` 是第几个交易日，从 0 开始，必须递增。

## 叠加

`run(candles, options)` 收到的 `candles` 是 `{ time, open, high, low, close, volume, closed }` 数组，`time` 是 UTC 秒，只到研究日期为止。返回：

- `lines`：最多 8 条线。`points` 是 `{ time, price }` 数组，`color` 用 `#rrggbb`，不写就自动配色。
- `marks`：标记。`side` 写 `buy`、`sell` 或 `note`，`text` 是文字。

## 只和这台电脑有关的设置

数据放在哪里这类内容写进同一个文件夹的 `config.json`，自己读取。它不算进策略的指纹，换个位置不会变成一次新的试验；其他 `.mjs`、`.js`、`.json` 一改，就算新的试验。
