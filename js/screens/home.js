// Home: pick a driver. (Opening from the hub skips this: the handoff names the kid.)

import { app } from '../app.js';
import { setView, pageHeader, HUB_URL, e } from '../ui.js';
import { mascot } from '../art.js';
import { currentStage, totalStars } from '../pathlogic.js';

export function render() {
  const cards = app.db.profiles.map(p => {
    const prog = app.prog(p.id);
    const stage = currentStage(prog);
    const meta = prog.placementDone || totalStars(prog) > 0
      ? `Stage ${stage.id}: ${e(stage.name)} · ${totalStars(prog)} ★`
      : 'Ready for the qualifying lap';
    return `<a class="kid-card" href="#/k/${e(p.id)}"><span class="av" aria-hidden="true">${e(p.avatar)}</span><span class="nm">${e(p.name)}</span><span class="meta">${meta}</span></a>`;
  }).join('');
  setView(`${pageHeader(null)}
    <div class="hero">${mascot('happy', { size: 150, label: 'Turbo the race car' })}<div><h1>Who's racing?</h1><p class="muted">Type fast, type clean, and earn TV tickets.</p></div></div>
    <div class="kid-grid">${cards}</div>
    ${app.db.hub ? '' : `<p class="note">This device is not linked to the family hub, so lessons won't earn TV tickets. Open Turbo Keys from the <a href="${HUB_URL}">family hub</a> to link it.</p>`}
    <p class="foot"><a href="#/grownups">Grown-ups</a></p>`);
}
