// Entry point: load data, handle the hub / family join links, and route between screens.

import { app, startSyncLoop } from './app.js';
import { escapeHtml } from './util.js';
import { readHandoff } from './hub-client.js';
import { refreshRates } from './hubtickets.js';
import { mascot } from './art.js';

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
let firstSyncChecked = false;

// A device that was just linked to the family has not pulled the family's progress yet. Routing
// now would send a kid whose progress lives in the cloud to the placement test (and placement
// never refreshes), so wait for the first sync, briefly and with a timeout, before deciding.
async function firstSync() {
  if (firstSyncChecked) return;
  firstSyncChecked = true;
  if (!app.db.sync || app.db.sync.last) return;
  document.getElementById('app').innerHTML = `<div class="panel center">${mascot('happy', { size: 120, label: '' })}<h1>Loading your progress…</h1><p class="muted">Getting your lessons from the family hub.</p></div>`;
  app.holdRender = true;
  try { await Promise.race([app.sync({ quiet: true }), new Promise(r => setTimeout(r, 8000))]); }
  finally { app.holdRender = false; }
}

async function route() {
  // From the hub: #hub=<code>&kid=<kid> links this device to the family and opens that kid.
  const handoff = readHandoff(location.hash);
  if (handoff) {
    app.joinFamily(handoff.code);
    history.replaceState(null, '', location.pathname + location.search);
    app.flushTickets(); // tickets that were waiting for a connection
    refreshRates(app.db.hub, app.storage);
    await firstSync();
    app.go(handoff.kid && app.profile(handoff.kid) ? '/k/' + handoff.kid : '/');
    return;
  }
  const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (hash.startsWith('join=')) {
    // A link from the hub: #join=hub-xxxxx-xxxxx-xxxxx-xxxxx links this device to the family.
    app.joinFamily(hash.slice(5));
    history.replaceState(null, '', location.pathname + location.search);
    await firstSync();
    app.go('/');
    return;
  }
  await firstSync();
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
