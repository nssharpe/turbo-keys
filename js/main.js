// Entry point: load data, handle the hub / family join links, and route between screens.

import { app, startSyncLoop } from './app.js';
import { escapeHtml } from './util.js';
import { readHandoff } from './hub-client.js';
import { getOutbox, refreshRates } from './hubtickets.js';

// [pattern, loader, exported entry point]. Screens export render({pid, arg, params})
// and may return a cleanup function. The first capture group is the kid id. The lesson and
// placement routes must keep matching BUSY_ROUTE in app.js (a sync never re-renders them).
const routes = [
  [/^\/?$/, () => import('./screens/home.js')],
  [/^\/k\/([\w-]+)$/, () => import('./screens/path.js')],
  [/^\/lesson\/([\w-]+)\/(S\d+L\d+)$/, () => import('./screens/lesson.js')],
  [/^\/placement\/([\w-]+)$/, () => import('./screens/placement.js')],
  [/^\/grownups$/, () => import('./screens/grownups.js')],
];

let cleanup = null;
let renderSeq = 0;

async function route() {
  // From the hub: #hub=<code>&kid=<kid> links this device to the family and opens that kid.
  const handoff = readHandoff(location.hash);
  if (handoff) {
    if (app.joinFamily(handoff.code)) app.sync();
    history.replaceState(null, '', location.pathname + location.search);
    getOutbox(app.storage).flush(app.db.hub); // tickets that were waiting for a connection
    refreshRates(app.db.hub, app.storage);
    app.go(handoff.kid && app.profile(handoff.kid) ? '/k/' + handoff.kid : '/');
    return;
  }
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
    if (pid && !app.profile(pid)) { app.go('/'); return; }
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
// Send any tickets that were waiting for a connection.
if (app.db.hub) getOutbox(app.storage).flush(app.db.hub);
window.addEventListener('online', () => { if (app.db.hub) getOutbox(app.storage).flush(app.db.hub); });
