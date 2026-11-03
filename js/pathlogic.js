// Which lessons are open, and small totals for the path screen. Pure, no DOM.

import { ALL_LESSONS, STAGES, stageOfLesson } from './curriculum.js';

export function starsOf(prog, lessonId) {
  const r = prog && prog.lessons && prog.lessons[lessonId];
  return (r && r.stars) || 0;
}

// The path is linear: lesson 1 is always open; every other lesson opens once the one before
// it has at least 1 star (placement marks the lessons it skips with 1 star).
export function isUnlocked(prog, lessonId) {
  const i = ALL_LESSONS.findIndex(l => l.id === lessonId);
  if (i < 0) return false;
  return i === 0 || starsOf(prog, ALL_LESSONS[i - 1].id) >= 1;
}

export function totalStars(prog) {
  return ALL_LESSONS.reduce((n, l) => n + starsOf(prog, l.id), 0);
}

export function stageProgress(prog, stage) {
  const done = stage.lessons.filter(l => starsOf(prog, l.id) >= 1).length;
  return { done, total: stage.lessons.length };
}

// The lesson right after this one on the path, or null at the end.
export function followingLesson(lessonId) {
  const i = ALL_LESSONS.findIndex(l => l.id === lessonId);
  return i >= 0 && i + 1 < ALL_LESSONS.length ? ALL_LESSONS[i + 1] : null;
}

// The stage a kid is "in": the stage of the first lesson that has no star yet.
export function currentStage(prog) {
  const next = ALL_LESSONS.find(l => starsOf(prog, l.id) === 0);
  return next ? stageOfLesson(next.id) : STAGES[STAGES.length - 1];
}
