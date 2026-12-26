// Runs the strategies written in the studio, in a thread and a context of their own: an endless loop
// or a full memory ends this thread and not the service, and the code sees no files and no network.
import vm from 'node:vm';
import { workerData } from 'node:worker_threads';

const { port, signal, kit } = workerData, flag = new Int32Array(signal), HEAD = "'use strict';", kept = new Map(), FIELDS = ['open', 'high', 'low', 'close', 'volume', 'time'], set = Float64Array.prototype.set;

function ready(code, file) {
  if (kept.has(code)) return kept.get(code);
  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } }), tools = new vm.Script(kit, { filename: 'script-kit.js' }).runInContext(context);
  const run = vm.compileFunction(HEAD + code, [], { parsingContext: context, filename: file, columnOffset: -HEAD.length }), unit = { tools, run };
  kept.set(code, unit); while (kept.size > 6) kept.delete(kept.keys().next().value);
  return unit;
}
// The line in the strategy that went wrong, from whatever the engine says about it.
function trouble(error, file) {
  const stack = String(error?.stack || ''), name = file.replace('.', '\\.'), spot = new RegExp(`${name}:(\\d+)(?::(\\d+))?`).exec(stack), caret = /\n( *)\^/.exec(stack);
  return { message: String(error?.message ?? error), kind: String(error?.name || ''), line: spot ? Number(spot[1]) : null, column: spot?.[2] ? Number(spot[2]) : caret ? caret[1].length + 1 : null };
}
port.on('message', ({ code, file, jobs, options }) => {
  const answer = { results: [], error: null, job: null }; let k = -1;
  try {
    const { tools, run } = ready(code, file), given = JSON.stringify(options);
    for (const job of jobs) {
      k++; const room = tools.room(job.time.length); for (const f of FIELDS) set.call(room[f], job[f]);
      tools.begin(given, job.open_end); run(); answer.results.push(tools.end()); Atomics.add(flag, 1, 1);
    }
  } catch (error) { answer.error = trouble(error, file); answer.job = k; }
  port.postMessage(answer); Atomics.add(flag, 0, 1); Atomics.notify(flag, 0);
});
