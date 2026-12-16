// TV tickets and results bookkeeping. Pure: no DOM at import time (npm test imports it in node).
//
// Ticket event (shared contract with the family hub, sent with hub-client.js's outbox):
//   { id: 'typing:<kid>:<ts>', kid, app: 'typing', tickets: int >= 1, ts, detail: 'Lesson 12 · 24 wpm' }
// Units = correct characters of a lesson that earned >= 1 star, x ticketMultiplier(stage, stars)
// (harder stages and more stars pay more), x typingMasteredFactor when the lesson already had
// 3 stars. Tickets = whole multiples of typingCharsPerTicket; the remainder stays in prog.ticketUnits.

import { getHub, effectiveSettings, createOutbox } from './hub-client.js';
import { ALL_LESSONS, nextLesson, stageOfLesson } from './curriculum.js';
import { starsFor, ticketUnitsFor, ticketMultiplier } from './engine.js';

export const SETTINGS_KEY = 'turbo-keys:hub-settings';
export const OUTBOX_KEY = 'turbo-keys:outbox';
export const DEFAULT_RATES = { typingCharsPerTicket: 100, typingMasteredFactor: 0.5 };
const MAX_TICKETS_PER_EVENT = 200; // the hub's rules reject more

const okNum = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;

// The two rates this app uses, taken from hub settings (or the defaults when missing or odd).
export function ratesFrom(settings) {
  const r = (settings && settings.rates) || {};
  return {
    typingCharsPerTicket: okNum(r.typingCharsPerTicket, 1e-9, 1e6) ? r.typingCharsPerTicket : DEFAULT_RATES.typingCharsPerTicket,
    typingMasteredFactor: okNum(r.typingMasteredFactor, 0, 1) ? r.typingMasteredFactor : DEFAULT_RATES.typingMasteredFactor,
  };
}

// Rates from the cached hub settings document (pending settings apply once their day starts).
export function cachedRates(storage, now) {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_RATES };
    return ratesFrom(effectiveSettings(JSON.parse(raw), now));
  } catch {
    return { ...DEFAULT_RATES };
  }
}

// Fetch the hub's settings and cache them. Never throws: offline just keeps the old cache.
export async function refreshRates(code, storage) {
  try {
    const hub = await getHub(code);
    if (hub && hub.settings) storage.setItem(SETTINGS_KEY, JSON.stringify(hub.settings));
  } catch { /* offline or blocked: keep what we had */ }
  return cachedRates(storage, Date.now());
}

// One outbox per storage object: pending ticket events live under turbo-keys:outbox until the hub confirms them.
let outbox = null;
let outboxStorage = null;
export function getOutbox(storage) {
  if (!outbox || outboxStorage !== storage) { outbox = createOutbox(storage, OUTBOX_KEY); outboxStorage = storage; }
  return outbox;
}

// Adds `units` to prog.ticketUnits and returns the whole tickets they make; the rest stays.
export function awardTickets(prog, units, perTicket) {
  const per = okNum(perTicket, 1e-9, 1e6) ? perTicket : DEFAULT_RATES.typingCharsPerTicket;
  const add = typeof units === 'number' && Number.isFinite(units) && units > 0 ? units : 0;
  const total = (Number(prog.ticketUnits) || 0) + add;
  const n = Math.min(MAX_TICKETS_PER_EVENT, Math.floor(total / per));
  prog.ticketUnits = total - n * per;
  return n;
}

function blankLesson() {
  return { stars: 0, bestWpm: 0, bestAcc: 0, plays: 0, lastTs: 0 };
}

// Record one finished lesson into `prog` and work out the tickets.
//   result = engine runStats() ({ wpm, accuracy, ms, correctChars })
//   ctx = { kid, hub (family code or null), rates, now }
// WPM is rounded once, here, before the stars are decided. With no hub code nothing is awarded
// and no units are banked (so a later join doesn't pay out old plays).
export function applyLessonResult(prog, lesson, stage, result, ctx) {
  const wpm = Math.round(result.wpm);
  const stars = starsFor(wpm, stage.targetWpm);
  const rec = prog.lessons[lesson.id] || (prog.lessons[lesson.id] = blankLesson());
  const starsBefore = rec.stars || 0;
  rec.stars = Math.max(starsBefore, stars);
  rec.bestWpm = Math.max(rec.bestWpm || 0, wpm);
  rec.bestAcc = Math.max(rec.bestAcc || 0, result.accuracy);
  rec.plays = (rec.plays || 0) + 1;
  rec.lastTs = ctx.now;
  prog.stats.charsTyped += result.correctChars;
  prog.stats.minutesTyped += result.ms / 60000;
  if (stars >= 1) prog.stats.lessonsDone += 1;

  let tickets = 0;
  let event = null;
  if (ctx.hub && stars >= 1) {
    const units = ticketUnitsFor(result.correctChars, starsBefore, stars, ctx.rates.typingMasteredFactor, ticketMultiplier(stage.id, stars));
    tickets = awardTickets(prog, units, ctx.rates.typingCharsPerTicket);
    if (tickets >= 1) {
      const n = ALL_LESSONS.findIndex(l => l.id === lesson.id) + 1;
      event = {
        id: `typing:${ctx.kid}:${ctx.now}`, kid: ctx.kid, app: 'typing', tickets, ts: ctx.now,
        detail: `Lesson ${n} · ${wpm} wpm`.slice(0, 80),
      };
    }
  }
  const next = nextLesson(prog);
  prog.stageUnlocked = Math.max(prog.stageUnlocked || 0, stageOfLesson(next.id).id);
  return { wpm, stars, starsBefore, tickets, event };
}

// Placement: WPM from a 60-second run -> the stage to start at.
export function placementStage(wpm) {
  if (wpm >= 25) return 7;
  if (wpm >= 20) return 6;
  if (wpm >= 15) return 4;
  if (wpm >= 10) return 2;
  return 1;
}

// Unlock up to `stage`: every lesson in earlier stages counts as passed with 1 star (so tickets
// for them still need real plays; nothing is awarded here).
export function applyPlacement(prog, stage, now) {
  for (const l of ALL_LESSONS) {
    if (stageOfLesson(l.id).id >= stage) continue;
    const rec = prog.lessons[l.id] || (prog.lessons[l.id] = { ...blankLesson(), lastTs: now });
    if (!rec.stars) rec.stars = 1;
  }
  prog.placementDone = true;
  prog.stageUnlocked = Math.max(prog.stageUnlocked || 0, stage);
}

// Everything that must happen the moment a lesson ends, in one synchronous call (so leaving the
// page right after the last key loses nothing): record the result into `prog`, and queue the ticket
// event in the persisted outbox. The caller saves the db and flushes the outbox afterwards.
//   args: { prog, lesson, stage, stats, kid, hub, rates, now, outbox }
// Returns { out (applyLessonResult), queued, prevBest }.
export function recordLessonFinish({ prog, lesson, stage, stats, kid, hub, rates, now, outbox }) {
  const prevBest = (prog.lessons[lesson.id] && prog.lessons[lesson.id].bestWpm) || 0;
  const out = applyLessonResult(prog, lesson, stage, stats, { kid, hub, rates, now });
  const queued = out.event ? outbox.add(out.event) : true;
  return { out, queued, prevBest };
}

// Send everything queued, and make sure an event added while another flush was in flight is
// covered too (hub-client's flush() hands a caller during a flush the OLD batch's result). Does
// nothing without a hub code or an empty outbox. Failed sends stay queued for the next call, which
// the app makes on its 60 s timer, on visibility changes, when the browser comes online, and at
// the next lesson finish. Resolves to the last flush's { sent, failed }.
export async function flushOutbox(storage, hub) {
  const outbox = getOutbox(storage);
  if (!hub || outbox.pending().length === 0) return { sent: 0, failed: 0 };
  let res = await outbox.flush(hub);
  // Events queued during that flush were not in its batch: one more pass picks them up.
  if (outbox.pending().length && res.sent > 0) res = await outbox.flush(hub);
  return res;
}

// How many more correct characters earn the next ticket, counting what a character is worth
// (`factor` = the stage/speed multiplier, times typingMasteredFactor on a lesson that already has
// 3 stars). Null when
// characters are worth nothing.
export function charsToNextTicket(units, perTicket, factor) {
  if (!(factor > 0)) return null;
  return Math.max(1, Math.ceil((perTicket - units) / factor));
}
