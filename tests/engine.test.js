import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, press, pause, resume, runStats, starsFor, ticketUnitsFor, ticketMultiplier } from '../js/engine.js';

test('"cat" typed c,x,a,t gives ok, wrong, ok, done with accuracy 0.75', () => {
  const run = createRun('cat', 0);
  assert.equal(press(run, 'c', 100), 'ok');
  assert.equal(press(run, 'x', 200), 'wrong');
  assert.equal(run.pos, 1);
  assert.equal(press(run, 'a', 300), 'ok');
  assert.equal(press(run, 't', 400), 'done');
  assert.equal(run.done, true);
  assert.equal(run.finishedAt, 400);
  assert.equal(runStats(run).accuracy, 0.75);
});

test('presses after done are ignored and do not affect accuracy', () => {
  const run = createRun('a', 0);
  assert.equal(press(run, 'a', 10), 'done');
  assert.equal(press(run, 'z', 20), 'ignored');
  assert.equal(runStats(run).accuracy, 1);
});

test('50-character text finished in 30 s is 20 wpm', () => {
  const text = 'a'.repeat(50);
  const run = createRun(text, 1000);
  for (let i = 0; i < 50; i++) press(run, 'a', 1000 + Math.round(((i + 1) * 30000) / 50));
  assert.equal(run.done, true);
  const s = runStats(run);
  assert.equal(s.ms, 30000);
  assert.equal(s.wpm, 20);
  assert.equal(s.correctChars, 50);
});

test('pausing mid-run excludes paused time from ms', () => {
  const run = createRun('abcd', 0);
  press(run, 'a', 5000);
  pause(run, 5000);
  resume(run, 15000);
  press(run, 'b', 16000);
  press(run, 'c', 17000);
  press(run, 'd', 20000);
  assert.equal(runStats(run).ms, 10000);
});

test('ms of an unfinished run uses the last press time and excludes a current pause', () => {
  const run = createRun('abcd', 0);
  press(run, 'a', 4000);
  pause(run, 4000);
  assert.equal(runStats(run, 30000).ms, 4000);
});

test('starsFor thresholds', () => {
  assert.equal(starsFor(18, 20), 2);
  assert.equal(starsFor(11, 20), 0);
  assert.equal(starsFor(20, 20), 3);
  assert.equal(starsFor(16, 20), 2);
  assert.equal(starsFor(12, 20), 1);
  assert.equal(starsFor(15.9, 20), 1);
});

test('ticketUnitsFor', () => {
  assert.equal(ticketUnitsFor(300, 3, 3, 0.5), 150);
  assert.equal(ticketUnitsFor(300, 0, 0, 0.5), 0);
  assert.equal(ticketUnitsFor(300, 1, 2, 0.5), 300);
  assert.equal(ticketUnitsFor(300, 0, 1, 0.5), 300);
  assert.equal(ticketUnitsFor(200, 0, 3, 0.5, 2), 400, 'the multiplier scales units');
  assert.equal(ticketUnitsFor(200, 3, 3, 0.5, 2), 200, 'and stacks with the replay factor');
});

test('ticketMultiplier: +10% per stage after the first, x1.1 for 2 stars, x1.25 for 3', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(ticketMultiplier(1, 1), 1);
  near(ticketMultiplier(1, 2), 1.1);
  near(ticketMultiplier(1, 3), 1.25);
  near(ticketMultiplier(8, 1), 1.7);
  near(ticketMultiplier(8, 3), 2.125);
  assert.equal(ticketMultiplier(5, 0), 0, 'no stars, no units');
  near(ticketMultiplier(undefined, 1), 1);
});

test('modifier keys are ignored and do not change accuracy', () => {
  const run = createRun('ab', 0);
  press(run, 'a', 10);
  for (const k of ['Shift', 'CapsLock', 'Alt', 'Control', 'Meta', 'Dead']) {
    assert.equal(press(run, k, 20), 'ignored');
  }
  assert.equal(runStats(run).accuracy, 1);
  assert.equal(run.pos, 1);
});

test('auto-repeat presses are ignored and do not change accuracy', () => {
  const run = createRun('ab', 0);
  press(run, 'a', 10);
  assert.equal(press(run, 'x', 20, { repeat: true }), 'ignored');
  assert.equal(press(run, 'b', 30, { repeat: true }), 'ignored');
  assert.equal(runStats(run).accuracy, 1);
  assert.equal(run.pos, 1);
});

test('space is a normal key and case matters', () => {
  const run = createRun('a B', 0);
  assert.equal(press(run, 'a', 1), 'ok');
  assert.equal(press(run, ' ', 2), 'ok');
  assert.equal(press(run, 'b', 3), 'wrong');
  assert.equal(press(run, 'B', 4), 'done');
});

test('accuracy of an empty run is 1', () => {
  assert.equal(runStats(createRun('abc', 0)).accuracy, 1);
});

import { isBrowserShortcut } from '../js/keyboard.js';

test('isBrowserShortcut: Ctrl/Meta/Alt chords are shortcuts, but AltGr (Ctrl+Alt) is typing', () => {
  assert.equal(isBrowserShortcut({ ctrlKey: true, altKey: false, metaKey: false }), true);
  assert.equal(isBrowserShortcut({ ctrlKey: false, altKey: false, metaKey: true }), true);
  assert.equal(isBrowserShortcut({ ctrlKey: false, altKey: true, metaKey: false }), true);
  assert.equal(isBrowserShortcut({ ctrlKey: true, altKey: true, metaKey: false }), false, 'AltGr on Windows');
  assert.equal(isBrowserShortcut({ ctrlKey: true, altKey: true, metaKey: true }), true);
  assert.equal(isBrowserShortcut({ ctrlKey: false, altKey: false, metaKey: false }), false);
});

import { newChars } from '../js/keyboard.js';

test('newChars: only text appended since the last look is new (dead keys, IME, soft keyboards)', () => {
  assert.equal(newChars('', "'"), "'");
  assert.equal(newChars('', 'á'), 'á');
  assert.equal(newChars('ab', 'abc'), 'c');
  assert.equal(newChars('abc', 'abc'), '', 'nothing new: no double counting');
  assert.equal(newChars('abc', 'ab'), '', 'a deletion adds nothing');
  assert.equal(newChars('abc', 'xyz'), '', 'a replacement (autocorrect) adds nothing');
  assert.equal(newChars(null, 'q'), 'q');
  assert.equal(newChars('a', 'a😀'), '😀');
});
