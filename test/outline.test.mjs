import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { count, crown, edit, fromText, heading, locate, readFile, tidy, toMarkdown, toOpml, walk, MOST } from '../public/app/outline.js';

const shape = nodes => nodes.map(n => n.kids?.length ? [n.title, shape(n.kids)] : n.title), bytes = text => new TextEncoder().encode(text).buffer;
// The smallest zip with one packed file in it.
function zip(name, text) {
  const title = Buffer.from(name), raw = Buffer.from(text), data = deflateRawSync(raw), local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(title.length, 26);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(title.length, 28);
  const from = local.length + title.length + data.length; end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(from, 16);
  const all = Buffer.concat([local, title, data, central, title, end]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

test('text: headings, lists, indents and bare numbering all become a tree', () => {
  assert.deepEqual(shape(fromText('# 研究\n## 数据\n- 价格\n  - 复权\n- 行业\n## 检验\n说明一句')), [['研究', [['数据', [['价格', ['复权']], '行业']], '检验']]]);
  assert.equal(fromText('# 甲\n说明一句\n第二句')[0].text, '说明一句\n第二句');
  assert.deepEqual(shape(fromText('数据\n\t价格\n\t\t复权\n\t行业\n检验')), [['数据', [['价格', ['复权']], '行业']], '检验']);
  assert.deepEqual(shape(fromText('一、数据\n1. 价格\n1.1 复权\n2. 行业\n二、检验\n（说明）')), [['一、数据', [['1. 价格', ['1.1 复权']], '2. 行业']], '二、检验']);
  assert.deepEqual(shape(fromText('- [x] **粗体** 和 [链接](https://example.com)\n- 第二条')), ['粗体 和 链接', '第二条']);
  assert.deepEqual(shape(fromText('甲\n乙\n丙')), ['甲', '乙', '丙']);
});

test('a single heading on top names the project', () => {
  const { name, nodes } = crown(fromText('# 均值回归\n## 什么时候有效\n## 怎样检验'), '文件名');
  assert.equal(name, '均值回归'); assert.deepEqual(shape(nodes), ['什么时候有效', '怎样检验']);
  assert.equal(crown(fromText('甲\n乙'), '文件名').name, '文件名');
  assert.throws(() => crown([], '空'), /没有找到标题/);
});

test('mind-map files: XMind, KityMinder, MindMup and nested JSON', async () => {
  const sheet = [{ rootTopic: { title: '动量', children: { attached: [{ title: '信号', notes: { plain: { content: '一段说明' } }, children: { attached: [{ title: '十二个月' }] } }, { title: '成本' }] } } }], x = await readFile('动量.xmind', zip('content.json', JSON.stringify(sheet)));
  assert.equal(x.name, '动量'); assert.deepEqual(shape(x.nodes), [['信号', ['十二个月']], '成本']); assert.equal(x.nodes[0].text, '一段说明');
  const km = await readFile('a.km', bytes(JSON.stringify({ root: { data: { text: '价值' }, children: [{ data: { text: '估值', note: '备注' }, children: [] }] }, template: 'default' })));
  assert.equal(km.name, '价值'); assert.equal(km.nodes[0].text, '备注');
  const mup = await readFile('b.mup', bytes(JSON.stringify({ title: '套利', id: 1, ideas: { 2: { title: '乙' }, 1: { title: '甲' } } })));
  assert.deepEqual([mup.name, shape(mup.nodes)], ['套利', ['甲', '乙']]);
  await assert.rejects(readFile('c.xmind', zip('else.txt', 'x')), /认不出/); await assert.rejects(readFile('d.json', bytes('{"a":')), /格式有错误/);
  await assert.rejects(readFile('e.xmind', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]).buffer), /打不开/);
});

test('a Chinese text file saved by an old Windows editor is still readable', async () => {
  const gbk = new Uint8Array([0xca, 0xfd, 0xbe, 0xdd, 0x0d, 0x0a, 0x09, 0xbc, 0xdb, 0xb8, 0xf1, 0x0d, 0x0a, 0xbc, 0xec, 0xd1, 0xe9]);
  assert.deepEqual(shape((await readFile('大纲.txt', gbk.buffer)).nodes), [['数据', ['价格']], '检验']);
});

test('outside data is cut down to a known shape', () => {
  const [a, b] = tidy([{ id: 'x', title: '甲'.repeat(500), text: 'x'.repeat(9000), evil: 1, go: { type: 'report', settings: { id: 'E02', more: 1 } }, kids: [{ id: 'x', title: '重复编号' }, { title: '' }] }, { title: '坏目标', go: { type: '../x' } }]);
  assert.equal(a.title.length, 200); assert.equal(a.text.length, 8000); assert.equal(a.evil, undefined); assert.deepEqual(a.go, { type: 'report', settings: { id: 'E02' } });
  assert.equal(a.kids.length, 1); assert.notEqual(a.kids[0].id, 'x'); assert.equal(b.go, undefined);
  assert.equal(count(tidy(Array.from({ length: MOST + 50 }, (_, i) => ({ title: String(i) })))), MOST);
});

test('editing: add, indent, outdent, move and remove keep every heading once', () => {
  const nodes = tidy([{ id: 'a', title: '甲', kids: [{ id: 'b', title: '乙' }] }, { id: 'c', title: '丙' }]), ids = () => { const out = []; walk(nodes, n => out.push(n.id)); return out.join(); };
  edit.indent(nodes, 'c'); assert.deepEqual(shape(nodes), [['甲', ['乙', '丙']]]); edit.indent(nodes, 'a'); assert.equal(ids(), 'a,b,c');
  edit.move(nodes, 'c', -1); assert.equal(ids(), 'a,c,b'); edit.outdent(nodes, 'c'); assert.deepEqual(shape(nodes), [['甲', ['乙']], '丙']); edit.outdent(nodes, 'c'); assert.equal(ids(), 'a,b,c');
  const fresh = edit.after(nodes, 'a', true); assert.equal(locate(nodes, fresh).path[0].id, 'a'); assert.equal(edit.remove(nodes, fresh), 'a'); assert.equal(edit.remove(nodes, 'a'), 'c'); assert.equal(ids(), 'c');
});

test('what goes out comes back in', async () => {
  const project = { name: '动量 & <大纲>', nodes: [heading('数据', { text: '第一行\n第二行', kids: [heading('价格', { kids: [heading('复权')] }), heading('行业')] }), heading('检验')] }, back = await readFile('x.md', bytes(toMarkdown(project)));
  assert.equal(back.name, project.name); assert.deepEqual(shape(back.nodes), shape(project.nodes)); assert.equal(back.nodes[0].text, '第一行\n第二行');
  assert.match(toOpml(project), /<title>动量 &amp; &lt;大纲&gt;<\/title>/); assert.match(toOpml(project), /_note="第一行&#10;第二行"/);
});
