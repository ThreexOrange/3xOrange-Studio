// One service per data folder: two of them would write over each other's state. The first holds a
// named pipe (a socket elsewhere), which goes when its process goes; whoever comes later is told
// over it where the first one can be reached.
import net from 'node:net';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const windows = process.platform === 'win32';
function placeOf(dir) {
  mkdirSync(dir, { recursive: true }); const real = realpathSync.native(dir), id = createHash('sha256').update(windows ? real.toLowerCase() : real).digest('hex').slice(0, 16);
  return windows ? `\\\\.\\pipe\\3xorange-studio-${id}` : join(tmpdir(), `3xorange-studio-${id}.sock`);
}
const ask = at => new Promise(done => {
  let text = ''; const line = net.connect(at), late = setTimeout(() => line.destroy(), 20000);   // the first one may still be starting
  line.setEncoding('utf8'); line.on('data', d => { text += d; }); line.on('error', () => {}); line.on('close', () => { clearTimeout(late); done(text.trim() || null); });
});

// Either { other: url } of the one that is running, or { ready(url), release() } for the one that may run.
export async function claim(dir) {
  const at = placeOf(dir); let tell; const url = new Promise(ok => { tell = ok; });
  const hold = () => new Promise((ok, no) => { const server = net.createServer(line => { line.on('error', () => {}); void url.then(u => line.end(u + '\n')); }); server.once('error', no); server.listen(at, () => ok(server)); });
  for (let round = 0; ; round++) {
    try { const server = await hold(); server.unref(); return { ready: tell, release: () => new Promise(ok => server.close(ok)) }; }
    catch (error) {
      if (error.code !== 'EADDRINUSE' || round > 3) throw error;
      const other = await ask(at); if (other) return { other };
      if (!windows) try { unlinkSync(at); } catch { /* somebody else tidied up */ }             // left behind by a crash
      await new Promise(ok => setTimeout(ok, 200));
    }
  }
}
