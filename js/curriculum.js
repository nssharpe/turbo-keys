// The lesson path: 12 stages. Pure data + logic, no DOM.
//
// Cumulative key sets: a stage's lessons may use every key introduced in that stage and
// earlier ones, plus space. Stages 6-8 (words, sentences, paragraphs) use the full set.
//
// Lesson = { id: 'S2L3', title, text, focus }
//   focus = the new keys a drill lesson introduces ('' for review, words, sentences, paragraphs).

import { WORDS, SENTENCES, PARAGRAPHS, LONG_PARAGRAPHS, TRICKY_TEXT, SPEED_RUNS, MARATHONS } from './texts.js';

const HOME = 'asdfghjkl;';
const TOP = 'qwertyuiop';
const BOTTOM = 'zxcvbnm,./';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const PUNCT = '\'?!-:"';
const DIGITS = '1234567890';

// ---------------------------------------------------------------------------------------
// Drills

function hashSeed(seed) {
  if (typeof seed === 'number') return seed >>> 0;
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// mulberry32: small deterministic PRNG.
function rng(seed) {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A drill of space-separated tokens of 3 characters drawn from `keys`. Deterministic for a given
// (keys, length, seed). The same token never appears twice in a row. A key listed more than once
// in `keys` is picked proportionally more often (used to weight new keys). The result is exactly
// `length` characters, never starts or ends with a space, and no token is longer than 3: when the
// length doesn't divide evenly, the last two tokens are shorter (for example "abc de f").
export function seededDrill(keys, length, seed) {
  const pool = [...keys].filter((c) => c !== ' ');
  if (pool.length === 0) throw new Error('seededDrill: no keys');
  const next = rng(seed);
  const pick = () => pool[Math.floor(next() * pool.length)];
  const token = (size) => { let t = ''; for (let i = 0; i < size; i++) t += pick(); return t; };
  const tokens = [];
  let left = length;
  while (left > 0) {
    const lead = tokens.length ? 1 : 0; // the space before this token
    const room = left - lead;
    let size = Math.min(3, room);
    if (room - size === 1) size = Math.max(1, size - 1); // never leave a lone trailing space
    const prev = tokens[tokens.length - 1];
    let t = token(size);
    // With one distinct key every token is identical; a repeat is then unavoidable.
    for (let tries = 0; t === prev && tries < 50; tries++) t = token(size);
    tokens.push(t);
    left -= lead + size;
  }
  return tokens.join(' ');
}

// ---------------------------------------------------------------------------------------
// Stage definitions

// Drill stages: `steps` lists the new keys introduced lesson by lesson; `reviews` extra
// lessons then mix everything in the stage's cumulative key set.
const DRILL_STAGES = [
  { name: 'Home row', targetWpm: 12, prior: '', pool: HOME, steps: ['fj', 'dk', 'sl', 'a;', 'gh'], reviews: 3 },
  { name: 'Top row', targetWpm: 15, prior: HOME, pool: TOP, steps: ['er', 'ui', 'wo', 'qp', 'ty'], reviews: 2 },
  { name: 'Bottom row', targetWpm: 15, prior: HOME + TOP, pool: BOTTOM, steps: ['vm', 'c,', 'x.', 'z/', 'bn'], reviews: 2 },
  {
    name: 'Capitals and punctuation',
    targetWpm: 18,
    prior: HOME + TOP + BOTTOM,
    pool: UPPER + PUNCT,
    steps: ['ASDFGHJKL', 'QWERTYUIOP', 'ZXCVBNM', "'?!", '-:"'],
    reviews: 2,
  },
  { name: 'Numbers', targetWpm: 15, prior: HOME + TOP + BOTTOM + UPPER + PUNCT, pool: DIGITS, steps: ['12', '34', '56', '78', '90'], reviews: 2 },
];

const FULL_KEYS = HOME + TOP + BOTTOM + UPPER + PUNCT + DIGITS;

function focusTitle(focus) {
  return [...focus].join(' ');
}

function buildDrillStage(def, stageIdx) {
  const keys = def.prior + def.pool;
  const lessons = [];
  let known = def.prior; // keys from earlier stages
  let stageSoFar = ''; // keys introduced earlier in this stage
  const n = def.steps.length + def.reviews;
  const baseLen = def.targetWpm * 5 + 20;
  const lenFor = (i) => Math.min(180, baseLen + 10 * i);

  def.steps.forEach((focus, i) => {
    const pool = focus.repeat(4) + stageSoFar.repeat(2) + known;
    stageSoFar += focus;
    // Deterministic: bump the seed until every focus key shows up in the drill.
    let seed = stageIdx * 1000 + i * 17 + 1;
    let text = seededDrill(pool, lenFor(i), seed);
    while ([...focus].some((c) => !text.includes(c))) text = seededDrill(pool, lenFor(i), ++seed);
    lessons.push({ title: `New keys: ${focusTitle(focus)}`, text, focus });
  });

  for (let r = 0; r < def.reviews; r++) {
    const i = def.steps.length + r;
    const text = seededDrill(keys, lenFor(i), stageIdx * 1000 + i * 17 + 1);
    const title = r === def.reviews - 1 ? `${def.name}: final review` : `${def.name}: review ${r + 1}`;
    lessons.push({ title, text, focus: '' });
  }
  return { keys, lessons, count: n };
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function buildStages() {
  const stages = [];
  DRILL_STAGES.forEach((def, i) => {
    const { keys, lessons } = buildDrillStage(def, i + 1);
    stages.push({ name: def.name, targetWpm: def.targetWpm, keys, lessons });
  });

  const wordLessons = chunk(WORDS, 20).map((ws, i) => ({
    title: `Word set ${i + 1}`,
    text: ws.join(' '),
    focus: '',
  }));
  stages.push({ name: 'Real words', targetWpm: 20, keys: FULL_KEYS, lessons: wordLessons });

  const sentenceLessons = chunk(SENTENCES, 3).map((ss, i) => ({
    title: `Sentences ${i + 1}`,
    text: ss.join(' '),
    focus: '',
  }));
  stages.push({ name: 'Sentences', targetWpm: 22, keys: FULL_KEYS, lessons: sentenceLessons });

  const paragraphLessons = PARAGRAPHS.map((p, i) => ({ title: `Story ${i + 1}`, text: p, focus: '' }));
  stages.push({ name: 'Short paragraphs', targetWpm: 25, keys: FULL_KEYS, lessons: paragraphLessons });

  // After the first path: longer, trickier and faster text with higher goals.
  const textStage = (name, targetWpm, texts, title) =>
    stages.push({ name, targetWpm, keys: FULL_KEYS, lessons: texts.map((t, i) => ({ title: `${title} ${i + 1}`, text: t, focus: '' })) });
  textStage('Long stories', 30, LONG_PARAGRAPHS, 'Long story');
  textStage('Tricky text', 30, TRICKY_TEXT, 'Tricky text');
  textStage('Speed runs', 36, SPEED_RUNS, 'Speed run');
  textStage('Marathon', 40, MARATHONS, 'Marathon');

  return stages.map((s, si) => ({
    id: si + 1,
    name: s.name,
    targetWpm: s.targetWpm,
    keys: s.keys,
    lessons: s.lessons.map((l, li) => ({ id: `S${si + 1}L${li + 1}`, ...l })),
  }));
}

export const STAGES = buildStages();
export const ALL_LESSONS = STAGES.flatMap((s) => s.lessons);

const BY_ID = new Map(ALL_LESSONS.map((l) => [l.id, l]));
const STAGE_OF = new Map(STAGES.flatMap((s) => s.lessons.map((l) => [l.id, s])));

export function lessonById(id) {
  return BY_ID.get(id);
}

export function stageOfLesson(id) {
  return STAGE_OF.get(id);
}

// progress = { lessons: { [lessonId]: { stars, ... } }, stageUnlocked: int (1-based) }
//
// Which lesson to play next:
//  1. Walk the lessons in path order and return the first one with 0 stars. A stage whose
//     lessons all have >= 1 star is finished, so the walk moves into the next stage, which
//     counts as unlocked from then on (a stale `stageUnlocked` therefore never blocks the
//     path, and a lesson in a later stage is never returned while an earlier one has 0 stars).
//  2. If every lesson has >= 1 star, return the first lesson with fewer than 3 stars.
//  3. If every lesson has 3 stars, return the last lesson.
export function nextLesson(progress) {
  const done = (progress && progress.lessons) || {};
  const starsOf = (l) => (done[l.id] && done[l.id].stars) || 0;
  const unplayed = ALL_LESSONS.find((l) => starsOf(l) === 0);
  if (unplayed) return unplayed;
  const unmastered = ALL_LESSONS.find((l) => starsOf(l) < 3);
  return unmastered || ALL_LESSONS[ALL_LESSONS.length - 1];
}
