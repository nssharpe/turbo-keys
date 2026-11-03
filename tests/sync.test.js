import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3, syncDoc, applyDoc, makeFamilyCode, isFamilyCode } from '../js/sync.js';
import { defaultDB, removeProfile, resetProgress, addProfile } from '../js/store.js';

const clone = x => JSON.parse(JSON.stringify(x));
const lesson = (o = {}) => ({ stars: 1, bestWpm: 10, bestAcc: 0.8, plays: 1, lastTs: 100, ...o });

// Two devices that have synced once: both start from the same base.
function twoDevices() {
  const base = syncDoc(defaultDB());
  return { base: clone(base), a: clone(base), b: clone(base) };
}

test('first sync with an empty cloud uploads this device as-is', () => {
  const local = syncDoc(defaultDB());
  assert.deepEqual(merge3(null, local, null), local);
});

test('two devices each finishing a different lesson: both are kept', () => {
  const { base, a, b } = twoDevices();
  a.progress.zyler.lessons['home-1'] = lesson({ plays: 2 });
  b.progress.zyler.lessons['home-2'] = lesson({ plays: 3 });
  const m = merge3(base, a, b);
  assert.deepEqual(Object.keys(m.progress.zyler.lessons).sort(), ['home-1', 'home-2']);
  assert.equal(m.progress.zyler.lessons['home-1'].plays, 2);
  assert.equal(m.progress.zyler.lessons['home-2'].plays, 3);
});

test('plays add up when the same lesson is played on both devices', () => {
  const { base } = twoDevices();
  base.progress.zyler.lessons['home-1'] = lesson({ plays: 2 });
  const a = clone(base), b = clone(base);
  a.progress.zyler.lessons['home-1'].plays = 5; // +3
  b.progress.zyler.lessons['home-1'].plays = 4; // +2
  const m = merge3(base, a, b);
  assert.equal(m.progress.zyler.lessons['home-1'].plays, 7);
  // Syncing again with nothing new changes nothing.
  assert.equal(merge3(m, clone(m), clone(m)).progress.zyler.lessons['home-1'].plays, 7);
});

test('the same lesson with 2 stars on A and 3 on B gives 3 stars; bests take the max', () => {
  const { base, a, b } = twoDevices();
  a.progress.kadyn.lessons['home-1'] = lesson({ stars: 2, bestWpm: 20, bestAcc: 0.9, lastTs: 500 });
  b.progress.kadyn.lessons['home-1'] = lesson({ stars: 3, bestWpm: 15, bestAcc: 0.95, lastTs: 300 });
  const l = merge3(base, a, b).progress.kadyn.lessons['home-1'];
  assert.equal(l.stars, 3);
  assert.equal(l.bestWpm, 20);
  assert.equal(l.bestAcc, 0.95);
  assert.equal(l.lastTs, 500);
  assert.equal(l.plays, 2);
});

test('ticketUnits add as remote + (local - base); spending is not undone', () => {
  const { base } = twoDevices();
  base.progress.zyler.ticketUnits = 10;
  const a = clone(base), b = clone(base);
  a.progress.zyler.ticketUnits = 14; // +4
  b.progress.zyler.ticketUnits = 7;  // -3 (spent)
  const m = merge3(base, a, b);
  assert.equal(m.progress.zyler.ticketUnits, 11);
  assert.equal(merge3(m, clone(m), clone(m)).progress.zyler.ticketUnits, 11);
  // Never negative.
  a.progress.zyler.ticketUnits = 0; b.progress.zyler.ticketUnits = 0;
  assert.equal(merge3(base, a, b).progress.zyler.ticketUnits, 0);
});

test('stats are counters, stageUnlocked is max, placementDone is OR', () => {
  const { base, a, b } = twoDevices();
  a.progress.zyler.stats.charsTyped = 100; a.progress.zyler.stats.lessonsDone = 2; a.progress.zyler.stats.minutesTyped = 5;
  b.progress.zyler.stats.charsTyped = 40; b.progress.zyler.stats.lessonsDone = 1; b.progress.zyler.stats.minutesTyped = 2;
  a.progress.zyler.stageUnlocked = 3; b.progress.zyler.stageUnlocked = 1;
  b.progress.zyler.placementDone = true;
  const p = merge3(base, a, b).progress.zyler;
  assert.deepEqual(p.stats, { charsTyped: 140, lessonsDone: 3, minutesTyped: 7 });
  assert.equal(p.stageUnlocked, 3);
  assert.equal(p.placementDone, true);
});

test('first join without a base: counters add, bests take the max', () => {
  const local = syncDoc(defaultDB()), remote = syncDoc(defaultDB());
  local.progress.zyler.ticketUnits = 5; remote.progress.zyler.ticketUnits = 8;
  local.progress.zyler.lessons.x = lesson({ plays: 2, stars: 3 });
  remote.progress.zyler.lessons.x = lesson({ plays: 4, stars: 1 });
  const p = merge3(null, local, remote).progress.zyler;
  assert.equal(p.ticketUnits, 13);
  assert.equal(p.lessons.x.plays, 6);
  assert.equal(p.lessons.x.stars, 3);
});

test('profiles: names follow whoever changed them; new kids appear; tombstones win', () => {
  const { base, a, b } = twoDevices();
  a.profiles.find(p => p.id === 'zyler').name = 'Zy';
  const dbB = applyDoc(defaultDB(), b);
  const kid = addProfile(dbB, 'Mamou', '🚗');
  dbB.progress[kid.id].ticketUnits = 3;
  const m = merge3(base, a, syncDoc(dbB));
  assert.equal(m.profiles.find(p => p.id === 'zyler').name, 'Zy');
  assert.equal(m.progress[kid.id].ticketUnits, 3);
  removeProfile(dbB, 'kadyn');
  const m2 = merge3(m, m, syncDoc(dbB));
  assert.ok(!m2.profiles.some(p => p.id === 'kadyn'));
  assert.equal(m2.progress.kadyn, undefined);
});

test('a progress reset (newer epoch) wins outright', () => {
  const { base, a, b } = twoDevices();
  a.progress.zyler.ticketUnits = 50;
  const dbB = applyDoc(defaultDB(), b);
  resetProgress(dbB, 'zyler');
  const m = merge3(base, a, syncDoc(dbB));
  assert.equal(m.progress.zyler.ticketUnits, 0);
});

test('the synced doc leaves out device settings, hub and sync state', () => {
  const db = defaultDB();
  db.settings.sound = false; db.hub = 'hub-aaaaa-bbbbb-ccccc-ddddd';
  const doc = syncDoc(db);
  assert.deepEqual(Object.keys(doc).sort(), ['deletedProfiles', 'profiles', 'progress', 'v']);
  assert.equal(JSON.stringify(doc).includes('hub-'), false);
});

test('applyDoc refills profiles and progress in place and keeps device settings', () => {
  const db = defaultDB();
  db.settings.sound = false;
  const prog = db.progress.zyler, prof = db.profiles[0];
  const doc = syncDoc(defaultDB());
  doc.progress.zyler.ticketUnits = 9;
  doc.profiles[0].name = 'Zy';
  applyDoc(db, clone(doc));
  assert.equal(db.progress.zyler, prog);
  assert.equal(db.profiles[0], prof);
  assert.equal(prog.ticketUnits, 9);
  assert.equal(prof.name, 'Zy');
  assert.equal(db.settings.sound, false);
});

test('family codes use the hub format', () => {
  const code = makeFamilyCode(n => Uint8Array.from({ length: n }, (_, i) => i));
  assert.ok(isFamilyCode(code), code);
  assert.match(code, /^hub-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}$/);
  assert.equal(isFamilyCode('mamou-abcde-abcde-abcde-abcde'), false);
  assert.equal(isFamilyCode('hub-abc'), false);
});
