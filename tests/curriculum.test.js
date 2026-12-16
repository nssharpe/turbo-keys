import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, ALL_LESSONS, seededDrill, lessonById, nextLesson, stageOfLesson } from '../js/curriculum.js';
import { FINGER, needsShift, shiftFinger } from '../js/keyboard.js';
import { WORDS, SENTENCES, PARAGRAPHS } from '../js/texts.js';

const TARGETS = [
  ['Home row', 12], ['Top row', 15], ['Bottom row', 15], ['Capitals and punctuation', 18],
  ['Numbers', 15], ['Real words', 20], ['Sentences', 22], ['Short paragraphs', 25],
  ['Long stories', 30], ['Tricky text', 30], ['Speed runs', 36], ['Marathon', 40],
];
const FINGERS = new Set(['L-pinky', 'L-ring', 'L-middle', 'L-index', 'R-index', 'R-middle', 'R-ring', 'R-pinky', 'thumb']);

test('12 stages in order with the specified names and target WPM, 6-10 lessons each', () => {
  assert.equal(STAGES.length, 12);
  STAGES.forEach((s, i) => {
    assert.equal(s.name, TARGETS[i][0]);
    assert.equal(s.targetWpm, TARGETS[i][1]);
    assert.equal(s.id, i + 1);
    assert.ok(s.lessons.length >= 6 && s.lessons.length <= 10, `${s.name} has ${s.lessons.length} lessons`);
  });
});

test('every lesson text uses only its stage cumulative keys (plus space)', () => {
  for (const stage of STAGES) {
    const allowed = new Set([...stage.keys, ' ']);
    for (const l of stage.lessons) {
      for (const ch of l.text) assert.ok(allowed.has(ch), `${l.id} uses "${ch}" outside stage ${stage.name}`);
    }
  }
});

test('stage key sets are cumulative', () => {
  for (let i = 1; i < STAGES.length; i++) {
    for (const ch of STAGES[i - 1].keys) assert.ok(STAGES[i].keys.includes(ch), `stage ${i + 1} lost "${ch}"`);
  }
  assert.equal(STAGES[0].keys, 'asdfghjkl;');
});

test('lesson ids are unique and shaped S<stage>L<n>', () => {
  const ids = ALL_LESSONS.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  STAGES.forEach((s, si) => s.lessons.forEach((l, li) => assert.equal(l.id, `S${si + 1}L${li + 1}`)));
  for (const l of ALL_LESSONS) assert.ok(l.title && l.title.length > 0);
});

test('every lesson fits 1-3 minutes at its stage target', () => {
  for (const stage of STAGES) {
    for (const l of stage.lessons) {
      assert.ok(l.text.length >= stage.targetWpm * 5, `${l.id} too short: ${l.text.length}`);
      assert.ok(l.text.length <= stage.targetWpm * 5 * 3, `${l.id} too long: ${l.text.length}`);
    }
  }
});

test('lesson text has no leading/trailing space and no double spaces', () => {
  for (const l of ALL_LESSONS) {
    assert.equal(l.text, l.text.trim(), l.id);
    assert.ok(!l.text.includes('  '), l.id);
  }
});

test('seededDrill is deterministic and varies with seed', () => {
  assert.equal(seededDrill('asdf', 100, 7), seededDrill('asdf', 100, 7));
  assert.notEqual(seededDrill('asdfjkl', 100, 7), seededDrill('asdfjkl', 100, 8));
});

test('seededDrill: exact length, only given keys, no same 3-letter group twice in a row', () => {
  for (const len of [60, 61, 100, 133, 180]) {
    for (const seed of [1, 2, 3, 99]) {
      const d = seededDrill('fj', len, seed);
      assert.equal(d.length, len);
      assert.ok(/^[fj ]+$/.test(d));
      assert.ok(!d.endsWith(' ') && !d.startsWith(' '));
      const groups = d.split(' ');
      for (let i = 1; i < groups.length; i++) assert.notEqual(groups[i], groups[i - 1]);
    }
  }
});

test('drill lessons are 60-180 chars and introduce their focus keys', () => {
  for (const stage of STAGES.slice(0, 5)) {
    for (const l of stage.lessons) {
      assert.ok(l.text.length >= 60 && l.text.length <= 180, `${l.id} ${l.text.length}`);
      for (const ch of l.focus) assert.ok(l.text.includes(ch), `${l.id} never shows focus key "${ch}"`);
    }
  }
});

test('each stage up to Numbers introduces every one of its new keys in some lesson', () => {
  let prev = '';
  for (const stage of STAGES.slice(0, 5)) {
    const fresh = [...stage.keys].filter((c) => !prev.includes(c));
    const focus = stage.lessons.map((l) => l.focus).join('');
    for (const c of fresh) assert.ok(focus.includes(c), `stage ${stage.name} never introduces "${c}"`);
    prev = stage.keys;
  }
});

test('authored texts: counts and shape', () => {
  assert.ok(WORDS.length >= 110 && WORDS.length <= 130);
  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.equal(SENTENCES.length, 24);
  assert.equal(PARAGRAPHS.length, 10);
  for (const s of SENTENCES) assert.ok(/[.!?]"?$/.test(s), s);
  for (const p of PARAGRAPHS) {
    const n = (p.match(/[.!?](\s|$)/g) || []).length;
    assert.ok(n >= 3 && n <= 4, `paragraph has ${n} sentences: ${p}`);
  }
});

test('FINGER covers every char of every lesson text, with valid fingers', () => {
  for (const l of ALL_LESSONS) {
    for (const ch of l.text) assert.ok(FINGER[ch], `${l.id}: no finger for "${ch}"`);
  }
  for (const v of Object.values(FINGER)) assert.ok(FINGERS.has(v));
  assert.equal(FINGER[' '], 'thumb');
});

test('FINGER: uppercase maps to its lowercase finger; shift is the opposite pinky', () => {
  for (const c of 'abcdefghijklmnopqrstuvwxyz') assert.equal(FINGER[c.toUpperCase()], FINGER[c]);
  assert.equal(FINGER.f, 'L-index');
  assert.equal(FINGER.j, 'R-index');
  assert.equal(FINGER.a, 'L-pinky');
  assert.equal(FINGER[';'], 'R-pinky');
  assert.equal(FINGER.t, 'L-index');
  assert.equal(FINGER.y, 'R-index');
  assert.equal(needsShift('A'), true);
  assert.equal(needsShift('a'), false);
  assert.equal(needsShift('?'), true);
  assert.equal(needsShift('5'), false);
  assert.equal(shiftFinger('A'), 'R-pinky');
  assert.equal(shiftFinger('J'), 'L-pinky');
  assert.equal(shiftFinger('a'), null);
});

test('lessonById finds lessons and returns undefined otherwise', () => {
  assert.equal(lessonById('S1L1').id, 'S1L1');
  assert.equal(lessonById('S8L10')?.id, 'S8L10');
  assert.equal(lessonById('S12L6')?.id, 'S12L6');
  assert.equal(lessonById('S13L1'), undefined);
  assert.equal(stageOfLesson('S3L2').id, 3);
});

// nextLesson: first 0-star lesson in path order; if a stage is all >= 1 star the next stage
// starts (and counts as unlocked); if everything has >= 1 star, first lesson under 3 stars,
// else the last lesson.
test('nextLesson: fresh or missing progress starts at S1L1', () => {
  assert.equal(nextLesson({ lessons: {}, stageUnlocked: 1 }).id, 'S1L1');
  assert.equal(nextLesson(null).id, 'S1L1');
  assert.equal(nextLesson({}).id, 'S1L1');
});

test('nextLesson: first 0-star lesson, skipping starred ones', () => {
  const p = { lessons: { S1L1: { stars: 2 }, S1L2: { stars: 1 }, S1L3: { stars: 0 } }, stageUnlocked: 1 };
  assert.equal(nextLesson(p).id, 'S1L3');
});

test('nextLesson: an earlier 0-star lesson wins over later starred ones', () => {
  const p = { lessons: { S1L2: { stars: 3 }, S1L3: { stars: 3 } }, stageUnlocked: 1 };
  assert.equal(nextLesson(p).id, 'S1L1');
});

function starAll(stageCount, stars) {
  const lessons = {};
  for (const s of STAGES.slice(0, stageCount)) for (const l of s.lessons) lessons[l.id] = { stars };
  return lessons;
}

test('nextLesson: finished stage rolls over to the next stage even if stageUnlocked is stale', () => {
  assert.equal(nextLesson({ lessons: starAll(1, 1), stageUnlocked: 1 }).id, 'S2L1');
  assert.equal(nextLesson({ lessons: starAll(3, 2), stageUnlocked: 2 }).id, 'S4L1');
});

test('nextLesson: does not jump past an incomplete stage', () => {
  const lessons = starAll(2, 1);
  delete lessons.S1L4;
  assert.equal(nextLesson({ lessons, stageUnlocked: 3 }).id, 'S1L4');
});

test('nextLesson: everything >= 1 star returns first lesson under 3 stars', () => {
  const lessons = starAll(12, 3);
  lessons.S3L2 = { stars: 1 };
  lessons.S5L1 = { stars: 2 };
  assert.equal(nextLesson({ lessons, stageUnlocked: 12 }).id, 'S3L2');
});

test('nextLesson: after lesson 60 (S8L10) comes the first new stage', () => {
  assert.equal(nextLesson({ lessons: starAll(8, 3), stageUnlocked: 8 }).id, 'S9L1');
});

test('nextLesson: all 3 stars returns the last lesson', () => {
  const last = ALL_LESSONS[ALL_LESSONS.length - 1];
  assert.equal(nextLesson({ lessons: starAll(12, 3), stageUnlocked: 12 }).id, last.id);
});

test('seededDrill: every token is at most 3 characters, whatever the length (incl. multiples of 4)', () => {
  for (let len = 20; len <= 180; len++) {
    for (const keys of ['fj', 'asdfjkl;', "ASDFGHJKL'?!"]) {
      const d = seededDrill(keys, len, len);
      assert.equal(d.length, len, `length ${len}`);
      for (const tok of d.split(' ')) assert.ok(tok.length >= 1 && tok.length <= 3, `len ${len}: token "${tok}" in "${d}"`);
    }
  }
});

test('no drill lesson contains a token longer than 3 characters', () => {
  for (const stage of STAGES.slice(0, 5)) {
    for (const l of stage.lessons) for (const tok of l.text.split(' ')) assert.ok(tok.length <= 3, `${l.id}: "${tok}"`);
  }
});
