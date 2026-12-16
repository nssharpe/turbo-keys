// Typing engine. Pure: no DOM, no timers, no clock reads. Callers pass `now` (ms).
//
// Stop-on-error: a wrong key never advances the cursor. The score is correct characters
// per minute, shown as WPM = (chars / 5) / minutes. Accuracy (correct presses / all
// presses) is reported but is not part of the score.
//
// Run = {
//   text, pos,              pos = index of the next char to type = correct chars so far
//   presses, correct,       counted presses (ignored ones are not counted)
//   startedAt, lastTs,      lastTs = time of the last counted press
//   pausedMs, pausedAt,     total paused time, and the start of the current pause (or null)
//   done, finishedAt,
// }

const IGNORED_KEYS = new Set(['Shift', 'CapsLock', 'Alt', 'Control', 'Meta', 'Dead']);

export function createRun(text, now) {
  return {
    text,
    pos: 0,
    presses: 0,
    correct: 0,
    startedAt: now,
    lastTs: now,
    pausedMs: 0,
    pausedAt: null,
    done: false,
    finishedAt: null,
  };
}

// Returns 'ok' | 'wrong' | 'done' | 'ignored'. Mutates the run.
export function press(run, key, now, opts = {}) {
  if (run.done || run.pausedAt !== null) return 'ignored';
  if (opts.repeat || IGNORED_KEYS.has(key)) return 'ignored';
  run.presses++;
  run.lastTs = now;
  if (key !== run.text[run.pos]) return 'wrong';
  run.correct++;
  run.pos++;
  if (run.pos >= run.text.length) {
    run.done = true;
    run.finishedAt = now;
    return 'done';
  }
  return 'ok';
}

export function pause(run, now) {
  if (run.done || run.pausedAt !== null) return;
  run.pausedAt = now;
}

export function resume(run, now) {
  if (run.pausedAt === null) return;
  run.pausedMs += Math.max(0, now - run.pausedAt);
  run.pausedAt = null;
}

// Active time excludes paused intervals. A finished run ends at finishedAt; otherwise at
// `now` if given, else the last press. A pause in progress counts only up to its start.
export function runStats(run, now) {
  const end = run.done ? run.finishedAt : (now ?? run.lastTs);
  let paused = run.pausedMs;
  if (run.pausedAt !== null) paused += Math.max(0, end - run.pausedAt);
  const ms = Math.max(0, end - run.startedAt - paused);
  const correctChars = run.pos;
  const wpm = ms > 0 ? (correctChars / 5) / (ms / 60000) : 0;
  const accuracy = run.presses > 0 ? run.correct / run.presses : 1;
  return { wpm, accuracy, ms, correctChars };
}

export function starsFor(wpm, target) {
  if (wpm >= target) return 3;
  if (wpm >= 0.8 * target) return 2;
  if (wpm >= 0.6 * target) return 1;
  return 0;
}

// Harder stages and faster runs make each character worth more, the way later AMC problems pay
// more: +10% per stage after the first (stage 8 = x1.7, stage 12 = x2.1), and x1.1 for 2 stars, x1.25 for 3.
export const STAGE_BONUS = 0.1;
export const STAR_BONUS = [0, 1, 1.1, 1.25];

export function ticketMultiplier(stageId, stars) {
  const s = Number.isInteger(stageId) && stageId > 1 ? stageId - 1 : 0;
  return (1 + STAGE_BONUS * s) * (STAR_BONUS[stars] || 0);
}

// Units toward tickets: correct chars of a lesson that earned a star, times the stage/speed
// multiplier, reduced when the lesson already had 3 stars before this play.
export function ticketUnitsFor(correctChars, starsBefore, starsNow, masteredFactor, mult = 1) {
  if (starsNow === 0) return 0;
  const units = correctChars * mult;
  return starsBefore === 3 ? units * masteredFactor : units;
}
