# 写一个模块

一个模块就是 `public/modules/` 里的一个文件夹。放进去，按 F5 刷新，它就出现在模块库里；删掉文件夹，它就消失，别的模块不受影响。没有编译步骤，也没有框架，写普通的 JavaScript 就行。

## 从这里开始

新建 `public/modules/hello/index.js`：

```js
import { change, h, price } from '/app/ui.js';
import { figure, lineChart } from '/app/viz.js';

export default {
  title: '最近走势', group: '行情', icon: 'chart', desc: '当前股票最近 120 天的收盘价',
  min: { w: 220, h: 130 }, want: { w: 380, h: 240 }, body: 'fixed',
  mount(ctx) {
    ctx.live({
      on: ['day', 'symbol'],                                        // 研究日期或股票变了就重来
      load: () => ctx.api.get('candles', { symbol: ctx.link.get('symbol'), day: ctx.clock.date }),
      render(s) {
        const bars = s.bars.slice(-120), close = bars.map(b => b[4]);   // 每根是 [时间, 开, 高, 低, 收, 量]
        if (!bars.length) return ctx.host.replaceChildren(h('p.muted', '这一天它还没有上市。'));
        const box = figure(`${s.symbol} ${s.name}`, { className: 'grow', note: `收盘 ${price(close.at(-1))}，这一段 ${change(close.at(-1) / close[0] - 1)}` });
        ctx.host.replaceChildren(h('div.fill', box.el));
        lineChart(box.body, { n: bars.length, xLabel: i => new Date(bars[i][0] * 1000).toISOString().slice(0, 10), series: [{ name: '收盘', color: 'var(--viz-1)', values: close }], format: price }, { label: '最近走势' });
      }
    });
  }
};
```

拖动、改大小、联动、保存、撤销、点开和单独的窗口都由外壳负责，模块不用管自己在哪里、有多大。

## 模块要导出什么

| 字段 | 说明 |
| --- | --- |
| `title` | 名称，必填 |
| `mount(ctx)` | 把内容放进 `ctx.host`，必填。可以是异步函数 |
| `group`、`order` | 模块库里的分组：研究、行情、策略、检验、记录，不写归到“其他”。`order` 是组里的次序，不写是 50 |
| `icon`、`desc` | 图标名（见 `public/app/ui.js` 里的 `ICONS`）和一句话说明 |
| `min`、`want` | `{ w, h }`，单位是像素。`min` 是还看得清的最小尺寸，拖动时不会比它更小，不写是 200 × 120；`want` 是刚加进来时想要的大小，不写是 400 × 300 |
| `body` | 不写：有留白，内容多了在卡片里滚动。`'flush'`：没有留白。`'fixed'`：不滚动，自己管高度。可以合写成 `'flush fixed'` |
| `bare` | 写 `true` 就不显示标题，整条标题栏让给自己的控件，图表就是这样 |
| `words` | 一个正则。大纲标题里的字对上了，点它就打开这个模块 |
| `hidden` | 写 `true` 就不出现在模块库里 |
| `defaults` | 设置的初始值，存在 `ctx.settings` |
| `window` | `{ w, h }`，放到单独窗口时的大小，不写是 960 × 640 |
| `page(settings, link)` | 点开后要好几个模块一起看时用，见下 |

`mount` 可以返回 `{ destroy, menu, show }`，都可以不写：`destroy()` 在移除时调用；`menu()` 返回要加进卡片菜单的项目；`show(settings)` 在别的模块用 `ctx.open` 打开它、而它已经在屏幕上时调用。

同一个文件夹里有 `style.css` 会自动加载。卡片大小和窗口大小无关，所以样式要用容器查询：

```css
@container module (max-width: 360px) { .hello-more { display: none } }
```

模块出错只在自己的卡片里显示，可以点“重试”。

## 点开之后的页面

点标题会把模块单独放大成一页。这时 `ctx.compact` 是 `false`，适合把全部内容和设置都放出来；在布局上它是 `true`，只留最要紧的一件事。

有些模块点开后要和别的模块一起看，就写 `page`：

```js
import { row } from '/app/presets.js';

export default {
  // title、mount 等照常写
  page: settings => ({
    title: '案例',
    modules: { cases: { type: 'cases', settings }, chart: { type: 'chart' } },
    tree: row(['cases', 0.27], ['chart', 0.73])                      // 左右各占多少；上下排用 col
  })
};
```

返回里再加 `link: { strategy: 'E01' }`，这一页就有自己的股票和策略，不影响原来的布局。用户拖动过的大小会记住。

## ctx 里有什么

| 名称 | 用处 |
| --- | --- |
| `host`、`slot` | 内容区，以及标题栏里可以放小控件的位置 |
| `compact` | 见上一节 |
| `live({ load, render, on, area, calm })` | 读数据、画出来、变化时重来。回放很快时自动合并请求；`calm` 是回放时两次更新最少隔多少毫秒，给算得慢的模块用。返回 `{ refresh }` |
| `api.get(接口, 参数)`、`api.post(接口, 内容)` | 访问本机服务，出错时抛出带中文说明的错误 |
| `clock` | 研究日期：`date`、`day`（第几个交易日）、`dates`、`limit`（能看到的最后一天）、`latest`（是不是最新）、`set(day)`。`hidden` 为真是随机盲测 |
| `studio` | 当前数据集 `studio.dataset`，按代码查股票 `studio.byId` |
| `link.get(键)`、`link.set(键, 值)` | 同组共用的值：`symbol` 股票、`strategy` 当前策略、`pins` 图上还留着的策略、`indicators` 图上的自写指标、`focus` 图上要看的位置 |
| `on(名称, 函数)` | 监听 `day`、`symbol`、`strategy`、`pins`、`indicators`、`focus`、`theme`、`journal`、`strategies`、`project`，以及 `leave`（窗口要关了，最后一次保存的机会）。模块移除时自动停止 |
| `news.on(名称, 函数)` | 服务主动发来的消息：`strategy` 算好了一个策略，`dataset` 行情变长了。要用 `cleanup` 收尾 |
| `notice.send(名称)` | 告诉其他模块和窗口：`journal` 记录有新内容，`strategies` 策略变了，`scripts` 自己写的代码保存过了 |
| `settings`、`save(改动)` | 这张卡片的设置，随布局保存 |
| `area.getItem(键)`、`area.setItem(键, 值)` | 这张卡片的偏好，例如画线栏开不开；新加的同类卡片从上一次的偏好开始 |
| `store.get(键, 默认值)`、`store.set(键, 值)` | 和布局无关的内容，例如笔记 |
| `open(模块, { settings, link })` | 打开另一个模块：屏幕上有就跳过去，没有就放在右下角 |
| `enter(模块, { settings, link })` | 直接进入另一个模块的页面 |
| `modules` | 现在有的全部模块 |
| `paged` | 为真时，这一页的标题已经写明是哪个策略，卡片里不用再写 |
| `cleanup(函数)` | 登记移除时要做的清理 |
| `toast(文字)`、`retitle(文字)` | 弹一条提示，改标题栏上的名字 |

现成的零件：

- `/app/ui.js`：按钮、表格、分段按钮、滑条、菜单、对话框、数字格式。
- `/app/viz.js`：折线、柱、散点、区间图，带悬停读数和数据表。
- `/app/research.js`：股票的写法，在图上看一笔交易的 `showTradeOf`，以及 `withStrategy`。
- `/app/signals.js`：命中、误报、漏报的标记和说法。
- `/app/scripts.js`：自己写的指标和策略：列表、新建、打开代码、放到图上。

跟着当前策略走的模块从 `withStrategy(ctx, { load, render, on })` 开始，`load` 收到策略编号。没有选策略、还没有运行、缺数据这几种情况它会替你说明。照着 `public/modules/trades` 改最快。

## 常用接口

`day` 参数是日期文字，例如 `2024-05-17`；返回里的日子是第几个交易日，用 `dateOf(n)` 换成日期。

| 读取 | 参数 | 内容 |
| --- | --- | --- |
| `candles` | `symbol`、`interval`、`day` | K 线。`symbol` 写 `A/B` 是两只股票的比值 |
| `watch` | `day` | 全部股票当天的涨跌和量能 |
| `strategies`、`briefs`、`strategy` | `ids` 或 `id`、`day` | 策略名单；每个策略一行摘要；一个策略的全部版本和训练记录 |
| `signals` | `ids`、`symbol`、`day` | 一只股票图上的触发、命中、误报、漏报和旧版误报 |
| `scripts`、`script`、`script/draw` | `id`，看旧的一份加 `old`；`id`、`symbol`、`interval`、`day` | 自己写的指标和策略名单；一份代码；它在一只股票上画出来的内容 |
| `cases`、`next` | `id`、`kind`、`symbol`；`ids`、`symbol`、`way` | 逐条案例；下一个或上一个触发 |
| `report`、`report/trades` | `id`、`day`，可选 `start`、`risk`、`weight`、`gross` | 报告；成交明细 |
| `ruin` | `id`、`fall`、`days` | 破产风险 |
| `journal`、`dataset`、`import` | `type` | 试验记录；数据说明；导入进度 |

| 提交 | 内容 | 作用 |
| --- | --- | --- |
| `strategy/run` | `id` | 第一次在这份数据上计算一个策略，并登记 |
| `strategy/save` | `id`、`params`、`goal`、`exit`、`every`、`aim`、`note`、`from` | 存成新版本 |
| `strategy/remove` | `id`、`name` | 删除自己存的版本，记录里仍然留着 |
| `script/save`、`script/remove` | `id`（不写就是新建）、`code`、`symbol`、`day`；`id` | 保存代码并在一只股票上试跑；删除，旧的仍留着 |
| `note`、`void` | `target`、`text`；`id`、`reason` | 给一条记录加说明；作废一条记录 |
| `dataset`、`import`、`unseal` | `id`；`path`、`name`、`sealedFrom`；`reason` | 换数据集；导入行情；打开封存段 |
| `state` | `key`、`value` | 保存界面状态，一般用 `ctx.store` 就够 |

## 几条规矩

1. 只用研究日期之前的数据。服务端已经截断，模块不要自己去猜后面。
2. 没有的数据写“缺数据”，不用别的数顶替；近似的标“近似”。
3. 整个界面不滚动。卡片缩到 `min` 那么大也要能看：先留最要紧的，放不下的藏起来，点开后再全部显示。
4. `clock.hidden` 为真时，不要显示股票名称和日期。
5. 颜色用样式变量（`var(--viz-1)`、`var(--ink2)`、`var(--up)`），深浅两套主题才都能看清。
6. 自己监听窗口事件或开定时器时，用 `ctx.cleanup` 收尾。

## 加新的计算

计算写成纯函数放在 `core/`，网页和服务都能用，再在 `server/api.mjs` 里加一个接口，在 `test/` 里加测试。`core/` 的内容会算成一个指纹，写进每条试验记录：规则改过，旧结果旁边就会提示。只负责汇总结果的 `core/report.mjs` 不算在内。

自己的策略不用改 `core/`，放进 `private/` 就行，写法见 [private/README.md](../private/README.md)。
