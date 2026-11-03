// Persistence and the data model. Everything lives in one localStorage key.
// All Pages apps on nssharpe.github.io share an origin, so the key is namespaced.
//
// db = {
//   v,
//   profiles: [{id, name, avatar}],            ids 'zyler' / 'kadyn' are fixed so devices merge
//   progress: { [profileId]: Progress },
//   settings: { sound },                       per device, never synced
//   sync: null | { code, base, last },         family sync state (code = the hub family code)
//   hub: null | code,                          the hub family code this device is linked to
// }
// Progress = {
//   lessons: { [lessonId]: { stars, bestWpm, bestAcc, plays, lastTs } },
//   placementDone, stageUnlocked, ticketUnits,
//   stats: { charsTyped, lessonsDone, minutesTyped },
//   epoch,  // set when progress is reset, so sync knows the old progress is gone
// }

import { uid } from './util.js';

export const STORAGE_KEY = 'turbo-keys:v1';
export const DB_VERSION = 1;

export function newProgress() {
  return {
    lessons: {},
    placementDone: false,
    stageUnlocked: 0,
    ticketUnits: 0,
    stats: { charsTyped: 0, lessonsDone: 0, minutesTyped: 0 },
    epoch: 0,
  };
}

export function newProfile(name, avatar = '🏎️') {
  return { id: uid('p-'), name: name.trim(), avatar };
}

export function defaultDB() {
  // Fixed ids so the same kid on two devices merges cleanly.
  const profiles = [
    { id: 'zyler', name: 'Zyler', avatar: '🏎️' },
    { id: 'kadyn', name: 'Kadyn', avatar: '🚀' },
  ];
  const progress = {};
  for (const p of profiles) progress[p.id] = newProgress();
  return {
    v: DB_VERSION,
    profiles,
    progress,
    deletedProfiles: {},
    settings: { sound: true },
    sync: null,
    hub: null,
  };
}

// Fill in anything missing from older saves so the rest of the app can assume
// the full shape.
export function migrate(db) {
  const base = defaultDB();
  const out = { ...base, ...db };
  out.v = DB_VERSION;
  out.deletedProfiles = db.deletedProfiles || {};
  out.sync = db.sync || null;
  out.hub = db.hub || null;
  out.profiles = Array.isArray(db.profiles) ? db.profiles : base.profiles;
  out.settings = { ...base.settings, ...(db.settings || {}) };
  out.progress = {};
  for (const p of out.profiles) {
    const fresh = newProgress();
    const old = (db.progress || {})[p.id] || {};
    out.progress[p.id] = {
      ...fresh, ...old,
      lessons: { ...(old.lessons || {}) },
      stats: { ...fresh.stats, ...(old.stats || {}) },
    };
  }
  return out;
}

export function loadDB(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    console.warn('Could not read saved data', e);
  }
  return defaultDB();
}

export function saveDB(db, storage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(db));
    return true;
  } catch (e) {
    console.warn('Could not save', e);
    return false;
  }
}

export function addProfile(db, name, avatar) {
  const p = newProfile(name, avatar);
  db.profiles.push(p);
  db.progress[p.id] = newProgress();
  return p;
}

export function removeProfile(db, id) {
  db.profiles = db.profiles.filter(p => p.id !== id);
  db.deletedProfiles = { ...(db.deletedProfiles || {}), [id]: Date.now() };
  delete db.progress[id];
}

export function resetProgress(db, id) {
  db.progress[id] = { ...newProgress(), epoch: Date.now() };
}
