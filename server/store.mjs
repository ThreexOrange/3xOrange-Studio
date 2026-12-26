import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

// Interface state is a small key/value file. It is written whole, through a temporary
// file, so a crash can never leave half a document behind.
export function createState(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'state.json');
  let data = {}, timer = null;
  if (existsSync(file)) try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('not an object');
    data = saved;
  } catch { renameSync(file, `${file}.unreadable-${Date.now()}`); }        // start afresh, but keep what was there
  const flush = () => { clearTimeout(timer); timer = null; writeFileSync(file + '.tmp', JSON.stringify(data)); renameSync(file + '.tmp', file); };
  return {
    all: () => data,
    get: key => data[key],
    set(key, value) { if (value === null || value === undefined) delete data[key]; else data[key] = value; timer ??= setTimeout(flush, 250); },
    flush: () => { if (timer) flush(); }
  };
}

// The research journal only ever grows. Withdrawing an entry adds another line that says so.
export function createJournal(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'journal.jsonl'), entries = [];
  if (existsSync(file)) for (const line of readFileSync(file, 'utf8').split('\n')) if (line.trim()) try { entries.push(JSON.parse(line)); } catch {}
  return {
    add(type, body) {
      const entry = { id: randomUUID().slice(0, 8), at: new Date().toISOString(), type, ...body };
      appendFileSync(file, JSON.stringify(entry) + '\n');
      entries.push(entry);
      return entry;
    },
    list: type => type ? entries.filter(e => e.type === type) : entries,
    get: id => entries.find(e => e.id === id)
  };
}
