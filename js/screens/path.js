// The lesson path for one kid: #/k/<kid>. Stages with stars and locks, and a big "keep going" card.

import { app } from '../app.js';
import { setView, pageHeader, e } from '../ui.js';
import { STAGES, ALL_LESSONS, nextLesson, stageOfLesson } from '../curriculum.js';
import { starsOf, isUnlocked, stageProgress, totalStars } from '../pathlogic.js';
import { starSvg, mascot } from '../art.js';
import { cachedRates } from '../hubtickets.js';

const miniStars = n => [1, 2, 3].map(i => starSvg(i <= n, 18)).join('');

export function render({ pid }) {
  const kid = app.profile(pid);
  const prog = app.prog(pid);
  // First visit: the qualifying lap picks the starting stage.
  if (!prog.placementDone && totalStars(prog) === 0) { app.go('/placement/' + pid); return; }

  const next = nextLesson(prog);
  const nextStage = stageOfLesson(next.id);
  const nextN = ALL_LESSONS.findIndex(l => l.id === next.id) + 1;
  const rates = cachedRates(app.storage, Date.now());
  const meterPct = Math.min(100, Math.round(100 * (prog.ticketUnits || 0) / rates.typingCharsPerTicket));

  const stages = STAGES.map(stage => {
    const sp = stageProgress(prog, stage);
    const nodes = stage.lessons.map(l => {
      const i = ALL_LESSONS.findIndex(x => x.id === l.id) + 1;
      const stars = starsOf(prog, l.id);
      const open = isUnlocked(prog, l.id);
      const label = `Lesson ${i}, ${l.title}, ${open ? stars + ' of 3 stars' : 'locked'}`;
      if (!open) {
        return `<div class="node locked" role="link" aria-disabled="true" aria-label="${e(label)}"><span class="num">🔒</span><span class="nm">${e(l.title)}</span><span class="mini">Locked</span></div>`;
      }
      const cls = ['node', stars >= 1 ? 'passed' : '', l.id === next.id ? 'next' : ''].join(' ');
      return `<a class="${cls}" href="#/lesson/${e(pid)}/${l.id}" aria-label="${e(label)}">${l.id === next.id ? '<span class="go">GO!</span>' : ''}<span class="num">${i}</span><span class="nm">${e(l.title)}</span><span class="mini" aria-hidden="true">${miniStars(stars)}</span></a>`;
    }).join('');
    return `<section class="stage" aria-label="Stage ${stage.id}">
      <div class="stage-head"><h2>Stage ${stage.id}: ${e(stage.name)}</h2><span class="tgt">${stage.targetWpm} WPM goal</span><span>${sp.done}/${sp.total} done</span></div>
      <div class="nodes">${nodes}</div></section>`;
  }).join('');

  setView(`${pageHeader(kid)}
    <div class="next-up">
      ${mascot('happy', { size: 110, label: '' })}
      <div class="txt"><span class="muted">Up next · Stage ${nextStage.id}</span><span class="big-title">Lesson ${nextN}: ${e(next.title)}</span></div>
      <a class="btn primary big" href="#/lesson/${e(pid)}/${next.id}">Race!</a>
    </div>
    ${app.db.hub ? `<div class="meter"><small>Ticket meter: ${Math.floor(prog.ticketUnits || 0)} of ${rates.typingCharsPerTicket} points to the next TV ticket. Later stages and more stars score more points per character.</small><div class="bar" role="img" aria-label="${meterPct} percent to the next ticket"><i style="width:${meterPct}%"></i></div></div>` : `<p class="note">Not linked to the family hub: lessons won't earn TV tickets here.</p>`}
    ${stages}
    <p class="foot"><a href="#/">Switch driver</a> · <a href="#/grownups">Grown-ups</a></p>`, { wide: true });
}
