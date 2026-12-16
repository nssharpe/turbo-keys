import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../js/store.js';
import { lessonById, stageOfLesson, ALL_LESSONS } from '../js/curriculum.js';
import {
  awardTickets, DEFAULT_RATES, ratesFrom, cachedRates, SETTINGS_KEY,
  applyLessonResult, placementStage, applyPlacement,
} from '../js/hubtickets.js';

test('awardTickets: 150 units at 100 per ticket is 1 ticket, 50 kept; +10 later keeps 60', () => {
  const prog = newProgress();
  assert.equal(awardTickets(prog, 150, 100), 1);
  assert.equal(prog.ticketUnits, 50);
  assert.equal(awardTickets(prog, 10, 100), 0);
  assert.equal(prog.ticketUnits, 60);
});

test('awardTickets: whole multiples only, remainder kept, bad input is harmless', () => {
  const prog = newProgress();
  assert.equal(awardTickets(prog, 250, 100), 2);
  assert.equal(prog.ticketUnits, 50);
  assert.equal(awardTickets(prog, 0, 100), 0);
  assert.equal(awardTickets(prog, -5, 100), 0);
  assert.equal(awardTickets(prog, NaN, 100), 0);
  assert.equal(prog.ticketUnits, 50);
  assert.equal(awardTickets(prog, 50, 0), 1, 'a zero rate falls back to the default of 100');
  assert.equal(prog.ticketUnits, 0);
});

test('awardTickets: never more than 200 tickets in one event; the rest stays in progress', () => {
  const prog = newProgress();
  assert.equal(awardTickets(prog, 100 * 250, 100), 200);
  assert.equal(prog.ticketUnits, 50 * 100);
});

test('ratesFrom / cachedRates: defaults, validation, pending settings', () => {
  assert.deepEqual(ratesFrom(null), DEFAULT_RATES);
  assert.deepEqual(ratesFrom({ rates: { typingCharsPerTicket: 80, typingMasteredFactor: 0.25 } }), { typingCharsPerTicket: 80, typingMasteredFactor: 0.25 });
  assert.deepEqual(ratesFrom({ rates: { typingCharsPerTicket: -1, typingMasteredFactor: 7 } }), DEFAULT_RATES);
  const mem = { getItem: k => (k === SETTINGS_KEY ? JSON.stringify({ rates: { typingCharsPerTicket: 50, typingMasteredFactor: 0.5 }, pending: { effectiveFrom: '2000-01-01', settings: { rates: { typingCharsPerTicket: 40, typingMasteredFactor: 0.5 } } } }) : null) };
  assert.equal(cachedRates(mem, Date.now()).typingCharsPerTicket, 40, 'pending settings apply once their day has started');
  assert.deepEqual(cachedRates({ getItem: () => 'not json' }, Date.now()), DEFAULT_RATES);
  assert.deepEqual(cachedRates({ getItem: () => null }, Date.now()), DEFAULT_RATES);
});

const L1 = ALL_LESSONS[0];
const base = { kid: 'zyler', hub: 'hub-abcde-abcde-abcde-abcde', rates: DEFAULT_RATES, now: 1762200000000 };
const result = (wpm, chars) => ({ wpm, accuracy: 0.9, ms: 60000, correctChars: chars });

test('applyLessonResult: a starred lesson earns units, whole tickets make an event', () => {
  const prog = newProgress();
  const stage = stageOfLesson(L1.id);
  const r = applyLessonResult(prog, L1, stage, result(stage.targetWpm, 120), base);
  assert.equal(r.stars, 3);
  assert.equal(r.tickets, 1);
  assert.equal(prog.ticketUnits, 50, '120 chars x1.25 for 3 stars = 150 units');
  assert.deepEqual(r.event, { id: 'typing:zyler:1762200000000', kid: 'zyler', app: 'typing', tickets: 1, ts: 1762200000000, detail: 'Lesson 1 · 12 wpm' });
  assert.ok(r.event.detail.length <= 80);
  assert.deepEqual({ ...prog.lessons[L1.id], lastTs: 0 }, { stars: 3, bestWpm: 12, bestAcc: 0.9, plays: 1, lastTs: 0 });
  assert.equal(prog.stats.lessonsDone, 1);
  assert.equal(prog.stats.charsTyped, 120);
  assert.equal(prog.stats.minutesTyped, 1);
});

test('applyLessonResult: 0 stars earns nothing and keeps the best result', () => {
  const prog = newProgress();
  const stage = stageOfLesson(L1.id);
  applyLessonResult(prog, L1, stage, result(stage.targetWpm, 100), base);
  const before = prog.ticketUnits;
  const r = applyLessonResult(prog, L1, stage, result(2, 200), { ...base, now: base.now + 1 });
  assert.equal(r.stars, 0);
  assert.equal(r.tickets, 0);
  assert.equal(r.event, null);
  assert.equal(prog.ticketUnits, before);
  assert.equal(prog.lessons[L1.id].stars, 3, 'stars never go down');
  assert.equal(prog.lessons[L1.id].bestWpm, 12);
  assert.equal(prog.lessons[L1.id].plays, 2);
});

test('applyLessonResult: replaying a 3-star lesson earns half the units', () => {
  const prog = newProgress();
  const stage = stageOfLesson(L1.id);
  applyLessonResult(prog, L1, stage, result(stage.targetWpm, 100), base);
  prog.ticketUnits = 0;
  const r = applyLessonResult(prog, L1, stage, result(stage.targetWpm, 200), { ...base, now: base.now + 5 });
  assert.equal(r.tickets, 1);
  assert.equal(prog.ticketUnits, 25, '200 x1.25 x0.5 = 125');
  const r2 = applyLessonResult(prog, L1, stage, result(stage.targetWpm, 100), { ...base, now: base.now + 9 });
  assert.equal(r2.tickets, 0);
  assert.equal(prog.ticketUnits, 87.5);
});

test('applyLessonResult: without a hub code nothing is awarded or banked', () => {
  const prog = newProgress();
  const stage = stageOfLesson(L1.id);
  const r = applyLessonResult(prog, L1, stage, result(stage.targetWpm, 500), { ...base, hub: null });
  assert.equal(r.stars, 3);
  assert.equal(r.tickets, 0);
  assert.equal(r.event, null);
  assert.equal(prog.ticketUnits, 0);
  assert.equal(prog.lessons[L1.id].stars, 3);
});

test('applyLessonResult: WPM is rounded once before stars (11.6 rounds to 12 and earns 3 stars on a target of 12)', () => {
  const prog = newProgress();
  const stage = stageOfLesson(L1.id);
  const r = applyLessonResult(prog, L1, stage, result(11.6, 100), base);
  assert.equal(r.wpm, 12);
  assert.equal(r.stars, 3);
});

test('applyLessonResult: moves stageUnlocked up to the stage of the next lesson', () => {
  const prog = newProgress();
  for (const l of ALL_LESSONS.filter(l => stageOfLesson(l.id).id === 1)) {
    applyLessonResult(prog, l, stageOfLesson(l.id), result(99, 10), base);
  }
  assert.equal(prog.stageUnlocked, 2);
});

test('placementStage thresholds', () => {
  const at = w => placementStage(w);
  assert.deepEqual([0, 9, 9.4].map(at), [1, 1, 1]);
  assert.deepEqual([10, 14].map(at), [2, 2]);
  assert.deepEqual([15, 19].map(at), [4, 4]);
  assert.deepEqual([20, 24].map(at), [6, 6]);
  assert.deepEqual([25, 80].map(at), [7, 7]);
});

test('applyPlacement: earlier stages get 1 star, nothing else changes, no tickets', () => {
  const prog = newProgress();
  prog.lessons.S1L1 = { stars: 3, bestWpm: 40, bestAcc: 1, plays: 4, lastTs: 5 };
  applyPlacement(prog, 4, 1762200000000);
  assert.equal(prog.placementDone, true);
  assert.equal(prog.stageUnlocked, 4);
  assert.equal(prog.lessons.S1L1.stars, 3, 'a better existing result stays');
  assert.equal(prog.lessons.S1L2.stars, 1);
  assert.equal(prog.lessons.S3L7.stars, 1);
  assert.equal(prog.lessons.S4L1, undefined);
  assert.equal(prog.lessons.S1L2.plays, 0);
  assert.equal(prog.ticketUnits, 0);
  assert.ok(lessonById('S3L7'));
});

test('applyPlacement: stage 1 only marks placement done', () => {
  const prog = newProgress();
  applyPlacement(prog, 1, 1);
  assert.equal(prog.placementDone, true);
  assert.equal(prog.stageUnlocked, 1);
  assert.deepEqual(prog.lessons, {});
});

// ---- recordLessonFinish: the result is recorded the moment the lesson ends ----
import { recordLessonFinish, getOutbox, OUTBOX_KEY } from '../js/hubtickets.js';

function memStorage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('recordLessonFinish: updates progress and queues the ticket event in one synchronous call', () => {
  const prog = newProgress();
  const storage = memStorage();
  const stage = stageOfLesson(L1.id);
  const outbox = getOutbox(storage);
  const r = recordLessonFinish({ prog, lesson: L1, stage, stats: result(stage.targetWpm, 120), outbox, ...base });
  assert.equal(r.out.stars, 3);
  assert.equal(r.queued, true);
  assert.equal(prog.lessons[L1.id].plays, 1);
  assert.equal(prog.lessons[L1.id].stars, 3);
  assert.equal(prog.ticketUnits, 50);
  const pending = outbox.pending();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, 'typing:zyler:1762200000000');
  assert.ok(JSON.parse(storage.getItem(OUTBOX_KEY)).length === 1, 'persisted to storage, so a closed tab loses nothing');
});

test('recordLessonFinish: no event without a hub or without a star; prevBest is reported', () => {
  const stage = stageOfLesson(L1.id);
  const storage = memStorage();
  const outbox = getOutbox(storage);
  const a = newProgress();
  const r1 = recordLessonFinish({ prog: a, lesson: L1, stage, stats: result(stage.targetWpm, 500), outbox, ...base, hub: null });
  assert.equal(r1.out.event, null);
  const b = newProgress();
  const r2 = recordLessonFinish({ prog: b, lesson: L1, stage, stats: result(1, 500), outbox, ...base });
  assert.equal(r2.out.stars, 0);
  assert.equal(outbox.pending().length, 0);
  const c = newProgress();
  c.lessons[L1.id] = { stars: 1, bestWpm: 9, bestAcc: 1, plays: 1, lastTs: 1 };
  assert.equal(recordLessonFinish({ prog: c, lesson: L1, stage, stats: result(stage.targetWpm, 10), outbox, ...base }).prevBest, 9);
});

// ---- flushOutbox: retries, and an event added during a flush still goes out ----
import { flushOutbox, charsToNextTicket } from '../js/hubtickets.js';

const ev = (n, ts = 1762200000000 + n) => ({ id: `typing:zyler:${ts}`, kid: 'zyler', app: 'typing', tickets: 1, ts, detail: `Lesson ${n} · 20 wpm` });
const HUB = 'hub-abcde-abcde-abcde-abcde';

test('flushOutbox: nothing to do without a hub code or without pending events (no network call)', async () => {
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls++; return { ok: true, status: 200 }; };
  try {
    const storage = memStorage();
    assert.deepEqual(await flushOutbox(storage, HUB), { sent: 0, failed: 0 });
    getOutbox(storage).add(ev(1));
    assert.deepEqual(await flushOutbox(storage, null), { sent: 0, failed: 0 });
    assert.equal(calls, 0);
  } finally { globalThis.fetch = realFetch; }
});

test('flushOutbox: a failed send stays queued and the next flush sends it', async () => {
  const realFetch = globalThis.fetch;
  let up = false;
  const sent = [];
  globalThis.fetch = async url => {
    if (!up) throw new Error('offline');
    sent.push(String(url));
    return { ok: true, status: 200 };
  };
  try {
    const storage = memStorage();
    const ob = getOutbox(storage);
    ob.add(ev(1));
    const r1 = await flushOutbox(storage, HUB);
    assert.equal(r1.sent, 0);
    assert.equal(ob.pending().length, 1, 'still queued');
    up = true;
    const r2 = await flushOutbox(storage, HUB);
    assert.equal(r2.sent, 1);
    assert.equal(ob.pending().length, 0);
    assert.equal(sent.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test('flushOutbox: an event added while a flush is in flight is sent by the follow-up flush', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  let release;
  const gate = new Promise(r => { release = r; });
  globalThis.fetch = async url => { await gate; sent.push(decodeURIComponent(String(url).split('/').pop().split('?')[0])); return { ok: true, status: 200 }; };
  try {
    const storage = memStorage();
    const ob = getOutbox(storage);
    const e1 = ev(1);
    const e2 = ev(2);
    ob.add(e1);
    const p1 = flushOutbox(storage, HUB); // batch = [e1], blocked on the gate
    ob.add(e2);                           // arrives mid-flight
    const p2 = flushOutbox(storage, HUB); // joins the in-flight flush: must still cover e2
    release();
    await Promise.all([p1, p2]);
    assert.deepEqual(sent.sort(), [e1.id, e2.id].sort());
    assert.equal(ob.pending().length, 0, 'the caller sees e2 as sent, not "offline"');
  } finally { globalThis.fetch = realFetch; }
});

test('charsToNextTicket: counts characters, not units, so the replay factor is included', () => {
  assert.equal(charsToNextTicket(30, 100, 1), 70);
  assert.equal(charsToNextTicket(30, 100, 0.5), 140);
  assert.equal(charsToNextTicket(99.5, 100, 1), 1);
  assert.equal(charsToNextTicket(100, 100, 1), 1, 'never less than 1');
  assert.equal(charsToNextTicket(0, 100, 0), null, 'a zero factor means replays earn nothing');
});

test('applyLessonResult: a late stage pays more per character than stage 1', () => {
  const last = ALL_LESSONS.find(l => l.id === 'S8L10');
  const stage = stageOfLesson(last.id);
  assert.equal(stage.id, 8);
  const prog = newProgress();
  const r = applyLessonResult(prog, last, stage, result(stage.targetWpm, 210), base);
  assert.equal(r.stars, 3);
  assert.equal(r.tickets, 4, '210 chars x1.7 (stage 8) x1.25 (3 stars) = 446 units');
  assert.ok(Math.abs(prog.ticketUnits - 46.25) < 1e-9);
  const prog2 = newProgress();
  const r2 = applyLessonResult(prog2, last, stage, result(Math.ceil(0.6 * stage.targetWpm), 210), base);
  assert.equal(r2.stars, 1);
  assert.equal(r2.tickets, 3, '210 x1.7 x1 = 357 units');
});
