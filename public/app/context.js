// What a module is handed when it mounts. A module only talks to the rest of the studio through
// this object, so its folder can be added or removed without touching anything else.
import { api, beforeLeaving, clock, studio, events, links, news, notice, store } from './state.js';
import { h, toast } from './ui.js';

const LINKED = ['symbol', 'strategy', 'pins', 'indicators', 'focus'], NOTICES = ['journal', 'strategies', 'project'];

/* hooks: { record(), changed(), open(type, options), enter(type, options), retitle(text), paged(type), modules() } */
export function createContext({ id, def, host, slot, compact, hooks }) {
  const cleanups = new Set(), bus = events(), channel = () => hooks.record()?.channel;
  let dead = false, held = {};
  const own = key => ctx.settings.own?.[key] ?? held[key] ?? links.get('A', key);
  const ctx = {
    id, host, slot, api, clock, studio, store, toast, notice, news,
    // Every module there is: { id, title, desc, icon, group, words, … }.
    get modules() { return hooks.modules?.() || []; },
    // True on the board, where a card shows the one thing that matters; false on the module's own page.
    compact,
    // Something above this card already says which strategy it is about, so the card need not.
    get paged() { return !!hooks.paged?.(def.id); },
    settings: { ...structuredClone(def.defaults || {}), ...structuredClone(hooks.record()?.settings || {}) },
    save(patch) { Object.assign(ctx.settings, patch); const r = hooks.record(); if (r) { r.settings = structuredClone(ctx.settings); hooks.changed(); } },
    // Preferences that belong to this card and travel with a saved layout.
    area: store.area(`mod:${id}:`, `mod:any-${def.id}:`),
    // Linked modules share stock, strategy, exit and place with their colour group. An unlinked one keeps its own.
    link: {
      get: key => channel() ? links.get(channel(), key) : own(key),
      set(key, value) { if (channel()) links.set(channel(), key, value); else { if (key === 'focus') held.focus = value; else ctx.save({ own: { ...ctx.settings.own, [key]: value } }); bus.emit(key, value); } }
    },
    // Names: day, symbol, strategy, pins, indicators, focus, theme, journal, strategies, project, and leave: the window is closing,
    // the last chance to save. The callback stops with the module.
    on(names, fn) { for (const name of [names].flat()) cleanups.add(name === 'day' ? clock.on(fn) : name === 'leave' ? beforeLeaving(fn) : NOTICES.includes(name) ? notice.on(name, fn) : bus.on(name, fn)); },
    cleanup: fn => { cleanups.add(fn); },
    open: (type, options = {}) => hooks.open(type, { from: id, ...options }),
    enter: (type, options = {}) => hooks.enter(type, { from: id, ...options }),
    retitle: text => hooks.retitle(text),
    /* Loads, renders and keeps up with changes. A newer question always wins; while the date is
     * playing, steps that arrive during a request are merged into one. `calm` is the least time
     * between two updates during a replay, for modules that are slow to work out or to draw. */
    live({ load, render, on = ['day'], area = host, calm = 0 }) {
      let busy = false, next = null, timer = 0, last = 0, wait = 0;
      async function run(why = 'other') {
        if (dead) return;
        if (busy) { next = next === 'other' ? next : why; return; }
        if (why === 'day' && calm && clock.playing) { const rest = last + calm - performance.now(); if (rest > 0) { wait ||= setTimeout(() => { wait = 0; void run('day'); }, rest); return; } }
        clearTimeout(wait); wait = 0; busy = true; next = null; last = performance.now(); if (why !== 'day' || !clock.playing) timer = setTimeout(() => area.classList.add('is-loading'), 220);
        try { const data = await load(); if (!dead && next !== 'other') render(data); }
        catch (error) { if (!dead && next !== 'other') area.replaceChildren(problem(error, error.status === 409 ? null : () => run())); if (!error.status) console.error(error); }
        finally { clearTimeout(timer); area.classList.remove('is-loading'); busy = false; }
        if (next && !dead) void run(next);
      }
      for (const name of [on].flat()) ctx.on(name, () => run(name === 'day' ? 'day' : 'other'));
      if (calm) cleanups.add(clock.onPlay(on => { if (!on && wait) { clearTimeout(wait); wait = 0; void run('day'); } }));
      cleanups.add(() => clearTimeout(wait));
      void run();
      return { refresh: () => run() };
    }
  };
  cleanups.add(links.on((c, key, value) => { if (c === channel()) bus.emit(key, value); }));
  return {
    ctx, handle: null,
    emit: (name, value) => bus.emit(name, value),
    // Leaving a group keeps what was on screen; joining one takes over the group's values.
    relink(before) { if (channel()) { delete ctx.settings.own; for (const key of LINKED) if (links.get(channel(), key) !== undefined) bus.emit(key, links.get(channel(), key)); } else ctx.save({ own: Object.fromEntries(['symbol', 'strategy', 'pins', 'indicators', 'exit'].map(k => [k, links.get(before, k)]).filter(([, v]) => v !== undefined)) }); },
    dispose() { dead = true; try { this.handle?.destroy?.(); } catch (error) { console.error(error); } for (const off of cleanups) try { off(); } catch (error) { console.error(error); } cleanups.clear(); host.replaceChildren(); slot.replaceChildren(); }
  };
}
export const problem = (error, retry) => h('div.module-error', h('p', error?.message || '这个模块出错了'), retry && h('button.btn.small', { type: 'button', onclick: retry }, '重试'));
