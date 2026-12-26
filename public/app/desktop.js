// Inside the Windows program the page talks to the window around it: the colours of the title
// bar, the last changes before it closes, and files that were just saved. In a browser: nothing.
import { store } from './state.js';
import { toast } from './ui.js';

const host = window.chrome?.webview;
export const desktop = !!host;
export function colours() {
  if (!host) return;
  const root = document.documentElement, css = getComputedStyle(root), value = name => css.getPropertyValue(name).trim();
  host.postMessage(`theme ${root.classList.contains('light') ? 'light' : 'dark'} ${value('--page')} ${value('--ink')}`);
}
export const openFolder = () => host?.postMessage('folder');

if (host) {
  host.addEventListener('message', async ({ data }) => {
    const [what, ...rest] = String(data).split(' '), text = rest.join(' ');
    if (what === 'closing') { try { await store.flush(); } finally { host.postMessage('flushed'); } }
    else if (what === 'saved') toast('已保存 ' + text.split('\\').pop(), { stay: 9000, action: { label: '打开', run: () => host.postMessage('open ' + text) } });
  });
  // The browser's own menu has no place here, except where text is written or selected.
  addEventListener('contextmenu', e => { if (!e.target.closest?.('input,textarea,[contenteditable]') && !String(getSelection())) e.preventDefault(); });
}
