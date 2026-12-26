// The layouts that come with the studio. Trees as in layout.js; ids only have to be unique.
const leaf = id => ({ id }), split = dir => (...kids) => ({ dir, kids: kids.map(k => typeof k[0] === 'string' ? leaf(k[0]) : k[0]), size: kids.map(k => k[1]) }), row = split('row'), col = split('col');
export { row, col };

export const BUILT = [
  { id: 'main', name: '默认布局', modules: { 'outline-1': { type: 'outline' }, 'chart-1': { type: 'chart' }, 'report-1': { type: 'report' }, 'strategies-1': { type: 'strategies' }, 'watchlist-1': { type: 'watchlist' } },
    tree: row(['outline-1', 0.17], [col(['chart-1', 0.64], ['report-1', 0.36]), 0.59], [col(['strategies-1', 0.52], ['watchlist-1', 0.48]), 0.24]) }
];
export const EMPTY = { modules: { 'chart-1': { type: 'chart' } }, tree: leaf('chart-1') };
export const build = ({ tree, modules, dataset }) => ({ tree: structuredClone(tree), dataset, modules: Object.fromEntries(Object.entries(modules).map(([id, m]) => [id, { channel: 'A', settings: {}, ...structuredClone(m) }])) });
