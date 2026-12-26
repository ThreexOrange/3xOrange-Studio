// The outline that comes with the studio: an empty frame for a piece of research, with every heading
// leading to a module that helps with it. It can be changed, removed and put back.
const node = (id, title, text, go, kids = []) => ({ id, title, ...(text && { text }), ...(go && { go: typeof go === 'string' ? { type: go } : go }), kids });

export const SAMPLE = {
  id: 'sample', name: '示例大纲',
  nodes: [
    node('s1', '一、问题', '一句话写清楚想知道什么，以及什么结果会说明想错了。', 'notes'),
    node('s2', '二、数据', '有哪些数据，缺什么，哪一段封存起来留到最后。', 'data', [
      node('s2a', '股票池', '包含哪些标的，有没有退市股。', 'watchlist'), node('s2b', '看图', '先挑几只看看，再动手写规则。', 'chart')]),
    node('s3', '三、策略', '把想法写成规则，每个版本写明改了什么。', 'strategies', [
      node('s3a', '写代码', '自己的指标和策略。', 'editor'), node('s3b', '示例：均线金叉', '自带的例子，用来熟悉操作。', { type: 'strategy', settings: { id: 'E01' } }), node('s3c', '版本对比', '新版本真的更好，还是只是多试了几次？', 'versions')]),
    node('s4', '四、检验', '逐日回放，只用当时已经有的数据。', 'report', [
      node('s4a', '逐条案例', '误报和漏报各有什么共同点？', 'cases'), node('s4b', '成交明细', '', 'trades'), node('s4c', '破产风险', '换个顺序再走一遍，撑不撑得住？', 'ruin')]),
    node('s5', '五、记录', '试过多少次、作废了哪些，都留在这里。', 'registry')
  ]
};
