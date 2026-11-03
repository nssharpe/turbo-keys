// Family sync: a three-way merge between the last synced copy (base), this
// device (local) and the cloud (remote). Pure functions, no network.
//
// Why three-way: a plain "take the max" merge lets a kid spend tickets on one
// device and get them back by syncing with another, and it loses progress made
// on two devices at once. With the base we know what each side *changed*:
//   counters (ticketUnits, stats, lesson plays)   remote + (local - base)
//   bests (stars, bestWpm, bestAcc, lastTs)       max
//   stageUnlocked                                 max
//   placementDone                                 OR
//   single values (profile name, avatar)          whichever side changed (local wins a tie)
//   lessons                                       merged per lesson id
//
// The synced document is profiles + progress. Sound, the hub link and the
// sync state itself are per-device and never travel.

import { newProgress } from './store.js';

export const SYNC_VERSION = 1;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The part of the database that travels between devices.
export function syncDoc(db) {
  return {
    v: SYNC_VERSION,
    profiles: db.profiles,
    deletedProfiles: db.deletedProfiles || {},
    progress: db.progress,
  };
}

// Replace an object's contents but keep the object itself: open screens hold
// references to a kid's profile and progress and keep writing to them.
function refill(target, source) {
  for (const k of Object.keys(target)) delete target[k];
  return Object.assign(target, source);
}

// Put a merged document back into the database, keeping device settings.
export function applyDoc(db, doc) {
  db.deletedProfiles = doc.deletedProfiles;
  const oldProfiles = new Map((db.profiles || []).map(p => [p.id, p]));
  db.profiles = doc.profiles.map(p => (oldProfiles.has(p.id) ? refill(oldProfiles.get(p.id), p) : p));
  const oldProgress = db.progress || {};
  const progress = {};
  for (const [id, pr] of Object.entries(doc.progress)) progress[id] = oldProgress[id] ? refill(oldProgress[id], pr) : pr;
  db.progress = progress;
  return db;
}

// One value that either side may have changed. Without a base (first sync on
// a device) the family's copy wins.
function pick(hasBase, b, l, r) {
  if (!hasBase) return r === undefined ? l : r;
  return same(l, b) ? (r === undefined ? l : r) : l;
}

function count(b, l, r) {
  return (r || 0) + ((l || 0) - (b || 0));
}

const STAT_COUNTERS = ['charsTyped', 'lessonsDone', 'minutesTyped'];

function mergeLesson(b = {}, l, r) {
  if (!l) return { ...r };
  if (!r) return { ...l };
  return {
    stars: Math.max(l.stars || 0, r.stars || 0),
    bestWpm: Math.max(l.bestWpm || 0, r.bestWpm || 0),
    bestAcc: Math.max(l.bestAcc || 0, r.bestAcc || 0),
    plays: Math.max(0, count(b.plays, l.plays, r.plays)),
    lastTs: Math.max(l.lastTs || 0, r.lastTs || 0),
  };
}

export function mergeProgress3(base, local, remote) {
  const l = local || newProgress();
  const r = remote || newProgress();
  // A reset starts a new "epoch": the newest reset wins outright.
  if ((l.epoch || 0) !== (r.epoch || 0)) return JSON.parse(JSON.stringify((l.epoch || 0) > (r.epoch || 0) ? l : r));
  const hasBase = !!base && (base.epoch || 0) === (l.epoch || 0);
  const b = hasBase ? base : newProgress();

  const out = newProgress();
  out.epoch = l.epoch || 0;

  const ll = l.lessons || {}, rl = r.lessons || {}, bl = b.lessons || {};
  for (const id of new Set([...Object.keys(ll), ...Object.keys(rl)])) {
    out.lessons[id] = mergeLesson(bl[id], ll[id], rl[id]);
  }

  out.ticketUnits = Math.max(0, count(b.ticketUnits, l.ticketUnits, r.ticketUnits));
  out.stageUnlocked = Math.max(l.stageUnlocked || 0, r.stageUnlocked || 0);
  out.placementDone = !!(l.placementDone || r.placementDone);

  const bst = b.stats || {}, lst = l.stats || {}, rst = r.stats || {};
  for (const k of STAT_COUNTERS) out.stats[k] = Math.max(0, count(bst[k], lst[k], rst[k]));
  return out;
}

/**
 * Merge three copies of the synced document. `base` may be null (this device
 * has never synced). Returns a new document.
 */
export function merge3(base, local, remote) {
  if (!remote) return JSON.parse(JSON.stringify(local));
  const hasBase = !!base;
  const b = base || { profiles: [], deletedProfiles: {}, progress: {} };

  const deletedProfiles = { ...remote.deletedProfiles };
  for (const [id, t] of Object.entries(local.deletedProfiles || {})) deletedProfiles[id] = Math.max(deletedProfiles[id] || 0, t);

  // Players. A kid created separately on two devices with the same name is one kid.
  const localProfiles = local.profiles.map(p => ({ ...p }));
  const localProgress = { ...local.progress };
  for (const p of localProfiles) {
    if (remote.profiles.some(q => q.id === p.id)) continue;
    const twin = remote.profiles.find(q => q.name.trim().toLowerCase() === p.name.trim().toLowerCase() && !local.profiles.some(x => x.id === q.id));
    if (twin && !b.profiles.some(q => q.id === p.id)) {
      localProgress[twin.id] = localProgress[p.id];
      delete localProgress[p.id];
      p.id = twin.id;
    }
  }
  const profiles = [];
  const progress = {};
  const order = [...remote.profiles.map(p => p.id), ...localProfiles.map(p => p.id)];
  for (const id of new Set(order)) {
    if (id in deletedProfiles) continue;
    const lp = localProfiles.find(p => p.id === id), rp = remote.profiles.find(p => p.id === id), bp = b.profiles.find(p => p.id === id);
    if (!lp || !rp) {
      // Only on one side. Removals leave a tombstone, so a missing profile
      // here is simply new.
      profiles.push({ ...(lp || rp) });
      progress[id] = JSON.parse(JSON.stringify((lp ? localProgress : remote.progress)[id] || newProgress()));
      continue;
    }
    const pHas = hasBase && !!bp;
    profiles.push({
      ...rp, ...lp,
      name: pick(pHas, bp && bp.name, lp.name, rp.name),
      avatar: pick(pHas, bp && bp.avatar, lp.avatar, rp.avatar),
    });
    progress[id] = mergeProgress3(pHas ? b.progress[id] : null, localProgress[id], remote.progress[id]);
  }

  return { v: SYNC_VERSION, profiles, deletedProfiles, progress };
}

// Family codes are the hub's: `hub-xxxxx-xxxxx-xxxxx-xxxxx`. Long and random,
// because the code is what keeps the data private. (The hub normally mints
// them; makeFamilyCode is here for tests and as a fallback.)
export function makeFamilyCode(rand = n => crypto.getRandomValues(new Uint8Array(n))) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = rand(20);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return `hub-${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}-${s.slice(15, 20)}`;
}

export function isFamilyCode(s) {
  return /^hub-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}$/.test(String(s || '').trim());
}
