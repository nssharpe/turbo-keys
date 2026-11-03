// Shared app state: the database, saving, navigation and family sync.
// Screens (Task 4) talk to this singleton: init, save, go, profile, prog, sync.

import { loadDB, saveDB } from './store.js';
import { toast } from './fx.js';
import { syncNow } from './cloud.js';
import { isFamilyCode } from './sync.js';
import { flushOutbox } from './hubtickets.js';

// Calm screens re-render when changes arrive from another device; a race or a
// lesson in progress must never be interrupted.
const BUSY_ROUTE = /^#\/(race|lesson|placement)/;

export const app = {
  db: null,
  storage: null,
  holdRender: false, // main.js sets this while it waits for the first sync, so no sync re-routes under it

  init() {
    try { this.storage = window.localStorage; this.storage.getItem('x'); }
    catch { this.storage = memoryStorage(); }
    this.db = loadDB(this.storage);
  },

  save() {
    if (!saveDB(this.db, this.storage)) toast('Could not save!', { sub: 'Storage is full or blocked.', icon: '⚠️' });
    if (this.db.sync) scheduleSync();
  },

  // Sync with the family's cloud copy now. Re-renders calm screens when
  // something arrived from another device (never mid-lesson), unless `quiet` (the caller is
  // about to route by itself).
  async sync({ quiet = false } = {}) {
    if (!this.db.sync) return { ok: false };
    clearTimeout(syncTimer);
    const res = await syncNow(() => this.db, this.storage);
    if (!quiet && !this.holdRender && res.ok && res.changed && !BUSY_ROUTE.test(location.hash) && !document.querySelector('#modal-root .modal-back')) {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
    return res;
  },

  // Link this device to the hub family (db.hub) and turn on cloud sync for it.
  joinFamily(code) {
    code = String(code || '').trim();
    if (!isFamilyCode(code)) return false;
    this.db.hub = code;
    if (!this.db.sync || this.db.sync.code !== code) this.db.sync = { code, base: null, last: null };
    this.save();
    return true;
  },

  // Send queued TV-ticket events to the hub (no-op without a hub code or with nothing queued).
  flushTickets() {
    return flushOutbox(this.storage, this.db.hub);
  },

  go(path) {
    const h = '#' + path;
    if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = h;
  },

  profile(pid) { return this.db.profiles.find(p => p.id === pid); },
  prog(pid) { return this.db.progress[pid]; },
};

// Saving schedules a sync a few seconds later, so a burst of saves is one upload.
let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => app.sync(), 4000);
}

// Progress sync and ticket delivery share the same triggers, so a brief outage never leaves
// tickets stuck in the outbox: every 60 s while visible, when the tab becomes visible, and when
// the browser comes back online.
export function startSyncLoop() {
  if (app.db.sync) setTimeout(() => app.sync(), 300);
  if (app.db.hub) setTimeout(() => app.flushTickets(), 500);
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (app.db.sync) app.sync();
    app.flushTickets();
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (app.db.sync) app.sync();
    if (document.visibilityState === 'visible') app.flushTickets();
  });
  window.addEventListener('online', () => {
    if (app.db.sync) app.sync();
    app.flushTickets();
  });
}

function memoryStorage() {
  const m = new Map();
  toast('Private mode: progress won\'t be saved', { icon: '⚠️', ms: 6000 });
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}
