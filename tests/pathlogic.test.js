import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../js/store.js';
import { ALL_LESSONS, STAGES } from '../js/curriculum.js';
import { isUnlocked, totalStars, followingLesson, currentStage, stageProgress } from '../js/pathlogic.js';
import { applyPlacement } from '../js/hubtickets.js';

test('a new kid can only play lesson 1; each star opens the next lesson', () => {
  const prog = newProgress();
  assert.equal(isUnlocked(prog, ALL_LESSONS[0].id), true);
  assert.equal(isUnlocked(prog, ALL_LESSONS[1].id), false);
  prog.lessons[ALL_LESSONS[0].id] = { stars: 1 };
  assert.equal(isUnlocked(prog, ALL_LESSONS[1].id), true);
  assert.equal(isUnlocked(prog, ALL_LESSONS[2].id), false);
  assert.equal(isUnlocked(prog, 'nope'), false);
});

test('placement into stage 4 opens exactly the first lesson of stage 4', () => {
  const prog = newProgress();
  applyPlacement(prog, 4, 1);
  const first = STAGES[3].lessons[0].id;
  assert.equal(isUnlocked(prog, first), true);
  assert.equal(isUnlocked(prog, STAGES[3].lessons[1].id), false);
  assert.equal(currentStage(prog).id, 4);
  assert.equal(totalStars(prog), STAGES.slice(0, 3).reduce((n, s) => n + s.lessons.length, 0));
  assert.deepEqual(stageProgress(prog, STAGES[0]), { done: STAGES[0].lessons.length, total: STAGES[0].lessons.length });
});

test('followingLesson walks the path and ends with null', () => {
  assert.equal(followingLesson(ALL_LESSONS[0].id).id, ALL_LESSONS[1].id);
  assert.equal(followingLesson(ALL_LESSONS[ALL_LESSONS.length - 1].id), null);
});
