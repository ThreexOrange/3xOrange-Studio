# 3xOrange Studio

模块化、可视化的量化研究软件。在图表上逐根回放一个策略，看它当时说了什么、后来对不对，再把已完成的部分汇总成一份实时报告。

![默认布局，显示的是模拟市场](docs/overview.png)

- **每张卡片只是一个模块。** 图表、报告、策略、大纲各占一张，用鼠标拖动位置和大小；点标题进入它自己的页面单独研究。
- **界面始终正好占满屏幕**，整页不用滚动，长列表只在自己的卡片里滚动。
- **指标和策略自己写**：像 TradingView 那样新建、写代码、放到图上，代码只存在自己的电脑里。
- **回放会说出对错**：触发、命中、误报、漏报，还有旧版本会误报、现在的版本避开了的地方。
- **研究大纲是自己的**：新建一个，或者导入思维导图文件，点标题就打开对应的模块。

它在你自己的电脑上运行，不联网取数据，不上传任何东西，也不下单。

## 开始

- **Windows**：仓库里没有现成的 exe，先照下面的“打包成 exe”做一个，之后双击 `3xOrange Studio.exe` 就行，拷到别的电脑也不用另装 Node.js。不想打包就用下面的 `npm start`。
- **macOS、Linux**：装好 [Node.js](https://nodejs.org) 22 或更新的版本，在这个文件夹里运行 `npm start`。没有其他依赖。

第一次打开看到的是**模拟市场**：120 只不存在的股票，价格和成交量都由程序生成，用来熟悉操作和检查计算。在它上面得到的命中率和收益，不能推到真实市场。

## 布局

| 想做什么 | 怎么做 |
| --- | --- |
| 移动卡片 | 拖标题栏。放到另一张卡片中间是互换，放到它的边上是插在那一侧 |
| 调整大小 | 拖两张卡片之间的缝，双击缝平分 |
| 点开一个模块 | 点标题，Esc 回来 |
| 添加 | 右上角“模块”，点一下出现在右下角，上面的卡片自动让位；也可以直接拖到想放的位置 |
| 关闭、撤销 | 标题栏右侧的 ×；Ctrl+Z 撤销移动、大小、添加和关闭，Ctrl+Shift+Z 重做 |
| 保存布局 | 布局名旁边的“保存”，或 Ctrl+S。没保存的改动下次打开也还在，随时可以还原到上次保存 |
| 换着用几套 | 布局名打开菜单：新建、另存为、打开、自动保存，也能导出成文件给别人 |
| 放到另一块屏幕 | 卡片菜单里的“放到单独的窗口” |
| 用键盘 | 选中标题栏后，Alt+方向键移动，Alt+Shift+方向键改大小，Enter 点开 |

卡片默认共用同一只股票和同一个策略：在股票池里点一只，图表和报告一起换过去。想同时看两只，在卡片菜单里把其中几张换成另一个颜色的组。

## 回放

1. 在图表上点“策略”，选要放到图上的策略，可以同时放几个。
2. 点“回放”，再点一根 K 线，从那里开始。也可以选日期、随机一天，或者“随机盲测”：随机挑一只股票和一天，隐去名称和日期，看完再揭晓。
3. 播放、暂停，或者一根一根走。所有卡片都跟着这个日期，报告也只算到这一天。

| 按键 | 作用 |
| --- | --- |
| Shift+→、Shift+← | 前进、后退一根 |
| Shift+↓ | 播放或暂停 |

播放时遇到新的触发会自动暂停，可以关掉；也可以直接跳到下一次触发。

图上的标记：

| 标记 | 意思 |
| --- | --- |
| 橙色实心三角 | **触发**，结果还没有揭晓 |
| 绿色实心三角 | **命中**：触发之后真的走出来了 |
| 红色空心三角 | **误报**：触发了，但没有走出来 |
| 蓝色空心菱形 | **漏报**：没有触发，行情却走出来了 |
| 灰色叉 | **旧版误报**：以前的版本会在这里误报，现在的版本不再触发 |
| 红色叉 | 当时的版本误报了，后来的版本已经改正 |

三角朝上是看涨，朝下是看跌。怎样算“走出来”，由每个策略自己的目标决定，例如“40 个交易日内最高涨到买入价的 1.2 倍”。结果要到能知道的那一天才揭晓，回放时不会提前露出来。

## 自己写指标和策略

两种代码用同一个编辑器，第一行决定它是哪一种：

| | 指标 `indicator('名称')` | 策略 `strategy('名称')` |
| --- | --- | --- |
| 做什么 | 在图上画线、区间、标记、气泡，发提示 | 同样能画，另外有进场和离场 |
| 在哪里 | 图表的“指标”，最上面是“我的指标” | “策略”列表 |
| 对错和报告 | 没有 | 回放判断对错，有报告、版本和自动训练 |

1. 点“新建指标”或“新建策略”，起个名字，选一个起点。
2. 在“代码编辑器”里改，按 Ctrl+S 保存。写错了会指出第几行，点一下就跳过去。
3. 点“放到图上”。之后每次保存，图上立刻更新。

```js
strategy('突破 20 日高点', { idea: '创新高以后还会不会继续涨？' });
const n = input.number('n', '看多少根', 20, { min: 5, max: 200 });
const top = ta.highest(high, n), atr = ta.atr(14);
plot(top, '上沿');
each(i => {
  if (i > 0 && close[i] > top[i - 1]) long(i, { stop: close[i] - 2 * atr[i], rr: 1.5 });
});
```

- 语言是 JavaScript，写法照着 Pine 来：`ta.ema`、`ta.crossover`、`plot` 的名字和算法与 TradingView 一致。编辑器里的“函数说明”列出全部函数，末尾有和 Pine 的对照。Pine 代码不能直接运行，要改写。
- 信号在收盘后出现，第二天开盘成交，扣滑点。离场可以是止损、止盈、反向信号或者 `flat(i)`；扣掉成本是赚的才算命中。
- 每次保存都留着上一份，在“以前保存过的”里能找回来。没保存的改动关掉软件也还在。
- 能导入、导出成文件。代码存在 `data/scripts/`，不上传，也不进版本库。
- 代码读不到文件，也上不了网，卡住会自动停下。但这不是严密的隔离，别人发来的代码请先看过再用。
- `label(i, 价格, 文字, { side: 'right' })` 的气泡放在 K 线右侧，几个挤在一起会自动错开，不会挡住 K 线。

## 更新一个策略

点开一个策略，进到它自己的页面：左边是版本和规则，中间是图表和报告，右边是逐条案例。

- 在“规则”里改参数、目标、退出方式，写一句改了什么，就存成一个新版本。新版本可以用在全部历史上，也可以从某一天起才用。
- 打开自动训练后，每隔一个月、一个季度或更久，用当天已经揭晓的结果重选一次参数，第二天起生效。这就是滚动盲测：每次判断都没有用过之后的数据。
- “版本”把每一版放在一起比：命中、漏报、收益、回撤，以及每轮训练改了什么。旧版本不会被覆盖。

## 报告

报告跟着研究日期实时更新，内容分五块：资金、回撤和曲线、交易、盲测、利润集中度，再加净值和余额、命中率变化、盈亏分布、每月收益等图。每张图都能切换成数据表。卡片大就多显示一些，点开是完整的一页。

在报告上点右键，可以“导出为 HTML”：一个文件，不联网也能打开，可以直接发给别人。成交明细能导出成 CSV。初始资金、每笔风险和仓位上限也在这个菜单里改。

## 研究大纲

自带一份示例大纲，可以改，也可以还原。每个课题新建一个项目，或者导入现成的思维导图：

- 能导入 XMind、FreeMind、MindManager、百度脑图、MindMup、ProcessOn 的文件，以及 OPML、Markdown、带缩进的文本。把文件拖进窗口也行。
- 列表和导图随时切换，标题可以直接改、拖动、增删。
- 点标题打开对应的模块。默认按标题里的字判断，右键“点它时打开…”可以自己指定；没有对应模块的标题会打开一页笔记。
- 能导出成 OPML 或 Markdown。

## 模块

| 分组 | 模块 |
| --- | --- |
| 研究 | **大纲**，**笔记**：固定一页，或者跟着股票换页 |
| 行情 | **图表**：K 线、指标、画线、叠加和回放<br>**股票池**：全部股票的涨跌和量能 |
| 策略 | **策略**：全部策略一览<br>**单个策略**、**版本**、**规则**<br>**代码编辑器**：自己写指标和策略<br>**案例**：命中、误报、漏报逐条列出，点一条图上就跳过去 |
| 检验 | **报告**、**成交明细**<br>**破产风险**：把日子换个顺序再走一遍，会不会撑不住 |
| 记录 | **试验记录**：每算一个版本、每次开封都记一笔<br>**数据**：来源、缺口、导入和封存段 |

图表的 K 线、指标、画线工具和叠加来自 [3xOrange.com](https://3xorange.com)。

自带三个示例策略：E01 均线金叉、E02 通道突破、E03 超跌反弹。它们是教科书里的写法，用来熟悉操作和检查计算，不是交易建议。

## 研究规则

这些规则写在程序里，不靠自觉：

- **研究日期**：回放到哪一天，所有模块就只能看到哪一天。之后的行情、信号和排名全部消失。
- **能成交的价格**：信号在收盘后才算出现，第二天开盘成交，另扣滑点。一根 K 线同时碰到止损和目标，按先止损算。
- **封存段**：导入时可以指定从哪天开始封存，任何模块都看不到，图表也一样。打开要写理由，打开之后不能再封上。
- **真实数据不会偷偷计算**：每个策略都要先点“运行”。参数、数据版本和计算规则的指纹写进只增不改的记录，报告里一直写着试过多少版。只能作废，不能删除。
- **缺数据就写缺数据**：策略需要的数据没有时显示“缺数据”，不用别的顶替。用近似算法的标“近似”。

## 换成自己的行情

准备一个文件夹，每只股票一个 `.csv`、`.csv.gz` 或 `.json` 文件，文件名就是代码，例如 `ABC.csv`：

```csv
date,open,high,low,close,volume
2024-01-02,10.20,10.85,10.11,10.60,1250000
```

第一行是列名。时间列可以叫 `date`、`time`、`datetime`、`timestamp`、`start` 或 `end`；`volume` 没有也能看图，但判断不了能不能成交，策略不会有信号。1 小时和 4 小时的文件会合成日线，图上仍能看原来的周期。

点左上角的数据名称，选“导入本机行情…”，填文件夹路径就行。也可以用命令，三个参数是文件夹、名称、从哪天开始封存（不写就不封存）：

```powershell
node server/import-cli.mjs "D:\行情\日线" 我的行情 2024-01-01
```

原文件只读不改。生成的数据放在 `data/`，不会进版本库。隔夜价格变动超过 4 倍的地方会单独处理：暴涨和像拆股的下跌在那里断开，不让它冒充大赢家；真实的暴跌保留。

## 加自己的东西

- **指标，和只看一只股票的策略**：在软件里写，见上面的“自己写指标和策略”。
- **要在股票之间排名、自己管仓位的策略，或者自己的行情**：放进 `private/`，不会进版本库，也不用改别的代码。它和内置策略一样能回放、出报告、比较版本。
- 不管写在哪里，策略用到了当时还没有的数据，都会被拒绝计算。策略包的写法和能直接运行的例子见 [private/README.md](private/README.md)。
- **写一个模块**：在 `public/modules/` 里放一个文件夹，刷新页面就出现在模块库里。见 [docs/MODULES.md](docs/MODULES.md)。

## 打包成 exe

在 64 位 Windows 上运行：

```powershell
node desktop/build.mjs
```

生成的 `3xOrange Studio.exe` 约 36 MB，里面有界面、本机服务和 Node.js。编译器用 Windows 自带的；另外需要 WebView2 的两个文件，会先在这台电脑的 NuGet 缓存和 Visual Studio 里找，找不到时会说明放到哪里。打包不下载任何东西。

- 旁边有 `data/` 和 `private/` 就用它们，所以放在这个文件夹里时，自己的行情和策略都在。
- 单独拷到别处也能用，数据放在 `%LOCALAPPDATA%\3xOrange Studio\data`，没有私有策略包。
- 窗口用 Windows 自带的 WebView2 显示。电脑上没有它时，改在浏览器里打开。
- 可以加 `--data=文件夹`、`--packs=文件夹`、`--port=端口`。

## 文件夹

| 位置 | 内容 |
| --- | --- |
| `core/` | 研究计算：特征、信号、盲测、交易、资金、报告。纯函数，网页和服务共用 |
| `server/` | 本机服务：读数据、算策略、写记录。只接受这台电脑的访问 |
| `public/` | 界面。`app/` 是外壳，`chart/` 是图表，`modules/` 里一个文件夹就是一个模块 |
| `desktop/` | Windows 程序的外壳和打包脚本 |
| `private/` | 自己的策略包，不进版本库 |
| `data/` | 导入的行情、自己写的指标和策略（`scripts/`）、布局、大纲、记录和笔记，不进版本库。换电脑时把它一起拷走 |
| `test/` | 自动测试，运行 `node --test` |

不用 exe 时，默认端口是 4860，被占用就往后找。环境变量 `PORT`、`STUDIO_DATA`、`STUDIO_PACKS` 和同名的启动选项作用相同。

## 现在做不到的

- 自带的示例策略只用日线。
- 导入的文件夹通常不含退市股，历史结果会偏好。软件会提示，但补不出来。
- 成本只算固定比例的滑点，没有算手续费、税、分红和借券。
- 没有实时行情，不连券商，不下单。
- exe 没有数字签名，发给别人时 Windows 可能会先拦一下。
- 只在 Windows 上实际用过。macOS、Linux、Firefox 和 Safari 还没有试。只接受本机访问，手机连不上。

这是研究工具，不是投资建议。

## 许可证

[MIT](LICENSE)：可以自由使用、修改和分发，也可以商用，只要保留版权声明。

`public/vendor/` 里的两个库不属于这个许可证，各按自己的来：Lightweight Charts 是 [Apache 2.0](public/vendor/LICENSE-lightweight-charts.txt)，要保留图表上的 TradingView 标志；technicalindicators 是 [MIT](public/vendor/LICENSE-technicalindicators.txt)。

---

**English.** 3xOrange Studio is a modular workbench for quantitative research. Write your own indicators and strategies in the built-in editor, in a small JavaScript dialect modelled on Pine; the code stays on your computer. Replay a strategy bar by bar on the chart and see what it said at the time: triggers, hits, false alarms, misses, and the places where an older version would have been wrong. A live test report follows the replay date and exports to a single HTML file. Every card is one module that can be dragged, resized or opened on a page of its own; layouts are saved by name; research outlines can be written in the app or imported from mind-map files. It runs on your own machine: a single `3xOrange Studio.exe` on Windows (build it with `node desktop/build.mjs`), or `npm start` with Node.js 22+ and no other dependencies elsewhere. It opens on a simulated market and imports folders of CSV or JSON price files. Signals fill at the next open, the last part of the data can be sealed until you open it with a written reason, and every test is recorded. The interface is in Chinese. Not investment advice. Released under the MIT License; the libraries in `public/vendor/` keep their own licences.
