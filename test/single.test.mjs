// The service as the desktop program uses it: one per data folder, and gone when the window is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { claim } from '../server/single.mjs';
import { ROOT } from '../server/index.mjs';

const dir = mkdtempSync(join(tmpdir(), '3xorange-single-')); test.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

test('the second one on a data folder is told where the first one is', async () => {
  const place = join(dir, 'a'), one = await claim(place), two = claim(place); one.ready('http://127.0.0.1:5'); assert.deepEqual(await two, { other: 'http://127.0.0.1:5' });
  if (process.platform === 'win32') assert.deepEqual(await claim(place.toUpperCase()), { other: 'http://127.0.0.1:5' }); assert.equal((await claim(join(dir, 'b'))).other, undefined); await one.release(); assert.equal((await claim(place)).other, undefined);
});

test('attached to a window: says its address, shares it, and saves when the line is let go', async () => {
  const start = () => { const p = spawn(process.execPath, [join(ROOT, 'server/index.mjs'), '--attached', '--port=0', '--data=' + join(dir, 'c'), '--packs=' + join(dir, 'none')], { stdio: ['pipe', 'pipe', 'inherit'] }); let text = ''; return { p, ready: new Promise(ok => p.stdout.on('data', d => { text += d; const m = /^READY (\S+)/m.exec(text); if (m) ok(m[1]); })), end: new Promise(ok => p.on('exit', ok)) }; };
  const first = start(), url = await first.ready; assert.equal((await (await fetch(url + '/api/ping')).json()).app, '3xorange-studio');
  const second = start(); assert.equal(await second.ready, url); assert.equal(await second.end, 0);
  await fetch(url + '/api/state', { method: 'POST', headers: { 'x-studio': '1', 'content-type': 'application/json' }, body: '{"key":"last","value":"word"}' }); first.p.stdin.end(); assert.equal(await first.end, 0); assert.equal(JSON.parse(readFileSync(join(dir, 'c', 'state.json'), 'utf8')).last, 'word');
});
