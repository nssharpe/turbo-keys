import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultDB, newProgress, migrate, loadDB, saveDB, addProfile, removeProfile, resetProgress, STORAGE_KEY,
} from '../js/store.js';

function memStorage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), _m: m };
}

test('default data has the kids zyler and kadyn, and a namespaced key', () => {
  const db = defaultDB();
  assert.deepEqual(db.profiles.map(p => p.id), ['zyler', 'kadyn']);
  assert.deepEqual(db.profiles.map(p => p.name), ['Zyler', 'Kadyn']);
  assert.equal(STORAGE_KEY, 'turbo-keys:v1');
  assert.deepEqual(Object.keys(db.progress).sort(), ['kadyn', 'zyler']);
  assert.equal(db.sync, null);
  assert.equal(db.hub, null);
  assert.deepEqual(db.settings, { sound: true });
});

test('new progress has the documented shape', () => {
  assert.deepEqual(newProgress(), {
    lessons: {}, placementDone: false, stageUnlocked: 0, ticketUnits: 0,
    stats: { charsTyped: 0, lessonsDone: 0, minutesTyped: 0 }, epoch: 0,
  });
});

test('save and load round-trip; garbage falls back to defaults', () => {
  const s = memStorage();
  const db = defaultDB();
  db.progress.zyler.ticketUnits = 7;
  assert.ok(saveDB(db, s));
  assert.ok(s._m.has('turbo-keys:v1'));
  assert.equal(loadDB(s).progress.zyler.ticketUnits, 7);
  s.setItem(STORAGE_KEY, '{not json');
  assert.deepEqual(loadDB(s).profiles.map(p => p.id), ['zyler', 'kadyn']);
});

test('migrate fills in missing fields and keeps what is there', () => {
  const db = migrate({
    profiles: [{ id: 'zyler', name: 'Zyler', avatar: 'x' }],
    progress: { zyler: { stageUnlocked: 2, stats: { charsTyped: 5 }, lessons: { a: { stars: 1 } } } },
    hub: 'hub-aaaaa-bbbbb-ccccc-ddddd',
  });
  assert.equal(db.progress.zyler.stageUnlocked, 2);
  assert.equal(db.progress.zyler.stats.charsTyped, 5);
  assert.equal(db.progress.zyler.stats.lessonsDone, 0);
  assert.equal(db.progress.zyler.lessons.a.stars, 1);
  assert.equal(db.progress.zyler.placementDone, false);
  assert.equal(db.hub, 'hub-aaaaa-bbbbb-ccccc-ddddd');
  assert.deepEqual(db.settings, { sound: true });
});

test('profiles: add, remove leaves a tombstone, reset bumps the epoch', () => {
  const db = defaultDB();
  const p = addProfile(db, '  Mamou ', '🚗');
  assert.equal(p.name, 'Mamou');
  assert.deepEqual(db.progress[p.id], newProgress());
  db.progress.zyler.ticketUnits = 4;
  resetProgress(db, 'zyler');
  assert.equal(db.progress.zyler.ticketUnits, 0);
  assert.ok(db.progress.zyler.epoch > 0);
  removeProfile(db, p.id);
  assert.ok(!db.profiles.some(q => q.id === p.id));
  assert.ok(db.deletedProfiles[p.id] > 0);
  assert.equal(db.progress[p.id], undefined);
});
