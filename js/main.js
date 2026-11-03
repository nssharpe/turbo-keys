// Entry point: load data, handle the family join link, and route between screens.

import { app, startSyncLoop } from './app.js';
import { escapeHtml } from './util.js';

// [pattern, loader, exported entry point]. Screens export render({pid, arg, params})
// and may return a cleanup function. Task 4 adds the real screens.
const routes = [
  [/^\/?$/, () => import('./screens/home.js')],
];

let cleanup = null;
let renderSeq = 0;

async function route() {
  const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (hash.startsWith('join=')) {
    // A link from the hub: #join=hub-xxxxx-xxxxx-xxxxx-xxxxx links this device to the family.
    if (app.joinFamily(hash.slice(5))) app.sync();
    history.replaceState(null, '', location.pathname + location.search);
    app.go('/');
    return;
  }
  const seq = ++renderSeq;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  for (const [re, load, entry = 'render'] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    const pid = m[1];
    if (re.source.startsWith('^\\/p\\/') && !app.profile(pid)) { app.go('/'); return; }
    const mod = await load();
    if (seq !== renderSeq) return;
    try {
      cleanup = (await mod[entry]({ pid, arg: m[2], params: m })) || null;
    } catch (e) {
      console.error(e);
      document.getElementById('app').innerHTML = `<div class="panel"><h2>Oops! Something broke.</h2><p class="muted">${escapeHtml(e.message || e)}</p><a class="btn primary" href="#/">Back home</a></div>`;
    }
    return;
  }
  app.go('/');
}

app.init();
// Ask the browser not to evict progress (Safari can clear unused sites' storage).
try { navigator.storage?.persist?.(); } catch { /* unsupported */ }
window.__turboStarted = true;
window.addEventListener('hashchange', route);
route();
startSyncLoop();
