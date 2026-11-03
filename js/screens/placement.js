// The placement test, shown the first time a kid opens the path: 60 seconds of sentences. The
// speed picks the stage to start at; the stages before it count as passed with 1 star.

import { app } from '../app.js';
import { setView, pageHeader, e } from '../ui.js';
import { STAGES } from '../curriculum.js';
import { SENTENCES } from '../texts.js';
import { mountTyping } from '../typingview.js';
import { placementStage, applyPlacement } from '../hubtickets.js';
import { mascot } from '../art.js';
import { confetti } from '../fx.js';
import { sfx } from '../audio.js';

const LIMIT_MS = 60000;

export function render({ pid }) {
  const kid = app.profile(pid);
  const prog = app.prog(pid);
  if (prog.placementDone) { app.go('/k/' + pid); return; }
  const root = setView(pageHeader(kid), { wide: true });
  const body = document.createElement('div');
  root.appendChild(body);
  let view = null;
  let showTimer = null;

  body.innerHTML = `<section class="panel center">
      ${mascot('cool', { size: 130, label: '' })}
      <h1>Qualifying lap, ${e(kid.name)}!</h1>
      <p>Type for <strong>60 seconds</strong> and we'll find the right starting line for you. A wrong key makes you stop and fix it, so go for accuracy.</p>
      <div class="actions">
        <button class="btn primary big" data-start>Start the lap</button>
        <button class="btn ghost" data-skip>Skip and start from the beginning</button>
      </div>
    </section>`;

  body.querySelector('[data-skip]').addEventListener('click', () => {
    applyPlacement(prog, 1, Date.now());
    app.save();
    app.go('/k/' + pid);
  });

  body.querySelector('[data-start]').addEventListener('click', () => {
    body.innerHTML = '';
    view = mountTyping(body, {
      titleHtml: '<h1>Qualifying lap</h1><span class="sub">60 seconds of sentences</span>',
      text: SENTENCES.join(' '),
      limitMs: LIMIT_MS,
      onFinish(stats) { done(stats); },
    });
  });

  // Recorded and saved at once; only the summary waits a moment.
  function done(stats) {
    const wpm = Math.round(stats.wpm);
    const stage = placementStage(wpm);
    applyPlacement(prog, stage, Date.now());
    app.save();
    showTimer = setTimeout(() => show(stats, wpm, stage), 250);
  }

  function show(stats, wpm, stage) {
    view.destroy();
    view = null;
    sfx('finish');
    confetti({ count: 80 });
    body.innerHTML = `<section class="panel results">
        ${mascot('wow', { size: 130, label: '' })}
        <h1>${wpm} WPM!</h1>
        <p>Accuracy ${Math.round(stats.accuracy * 100)}%. You start at <strong>Stage ${stage}: ${e(STAGES[stage - 1].name)}</strong>${stage > 1 ? '. The lessons before it are marked as done, but real plays still earn the tickets.' : '.'}</p>
        <div class="actions"><a class="btn primary big" href="#/k/${e(pid)}">Start racing</a></div>
      </section>`;
  }

  return () => { clearTimeout(showTimer); if (view) view.destroy(); };
}
