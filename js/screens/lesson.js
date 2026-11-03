// The typing screen for one lesson: #/lesson/<kid>/<lessonId>. The results replace the typing
// surface on the same route, so a sync arriving from another device can't restart a lesson
// (app.js treats #/lesson... as busy).

import { app } from '../app.js';
import { setView, pageHeader, e } from '../ui.js';
import { lessonById, stageOfLesson, ALL_LESSONS } from '../curriculum.js';
import { isUnlocked } from '../pathlogic.js';
import { mountTyping } from '../typingview.js';
import { recordLessonFinish, cachedRates, refreshRates, getOutbox, flushOutbox } from '../hubtickets.js';
import { showResults } from './results.js';

export function render({ pid, arg }) {
  const lesson = lessonById(arg);
  const prog = app.prog(pid);
  const kid = app.profile(pid);
  if (!lesson || !isUnlocked(prog, lesson.id)) { app.go('/k/' + pid); return; }
  const stage = stageOfLesson(lesson.id);
  const n = ALL_LESSONS.findIndex(l => l.id === lesson.id) + 1;

  const root = setView(`${pageHeader(kid)}<div id="stage"></div>`, { wide: true });
  const host = root.querySelector('#stage');
  if (app.db.hub) refreshRates(app.db.hub, app.storage); // keeps the cached ticket rates fresh

  const view = mountTyping(host, {
    titleHtml: `<h1>Lesson ${n}: ${e(lesson.title)}</h1><span class="sub">Stage ${stage.id} · ${e(stage.name)} · goal ${stage.targetWpm} WPM</span> <a class="chip" href="#/k/${e(pid)}">← Path</a>`,
    text: lesson.text,
    onFinish(stats) { finish(stats); },
  });

  let showTimer = null;

  // The result is recorded and saved the instant the lesson ends; only the results screen waits
  // a moment so the last character is seen. Leaving during that moment loses nothing.
  function finish(stats) {
    const now = Date.now();
    const hub = app.db.hub;
    const outbox = getOutbox(app.storage);
    const rates = cachedRates(app.storage, now);
    const { out, queued, prevBest } = recordLessonFinish({ prog, lesson, stage, stats, kid: pid, hub, rates, now, outbox });
    app.save();
    const sending = out.event && queued
      ? flushOutbox(app.storage, hub).then(() => !outbox.pending().some(p => p.id === out.event.id))
      : null;
    showTimer = setTimeout(() => {
      view.destroy();
      showResults({ pid, lesson, stage, n, out, stats, prevBest, rates, hub, queued, sending });
    }, 450);
  }

  return () => { clearTimeout(showTimer); view.destroy(); };
}
