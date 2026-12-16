// The results screen after a lesson. Not a route: lesson.js calls showResults() on its own route.

import { app } from '../app.js';
import { setView, pageHeader, starsHtml, HUB_URL, e } from '../ui.js';
import { mascot } from '../art.js';
import { followingLesson, isUnlocked } from '../pathlogic.js';
import { confetti } from '../fx.js';
import { sfx } from '../audio.js';
import { charsToNextTicket } from '../hubtickets.js';
import { ticketMultiplier } from '../engine.js';

const MOOD = ['sad', 'happy', 'wow', 'cool'];
const HEADLINE = ['Not quite yet!', 'Nice run!', 'Great driving!', 'Perfect lap!'];

const plural = n => `${n} ticket${n === 1 ? '' : 's'}`;

const fmt = x => (Math.round(x * 100) / 100).toString();

function ticketBox({ out, hub, queued, rates, prog, lesson, stage }) {
  if (!hub) {
    return `<div class="ticketbox">Join the family hub to earn TV tickets<small>Open Turbo Keys from the <a href="${HUB_URL}">family hub</a> to link this device.</small></div>`;
  }
  if (out.stars === 0) return '';
  // Count characters, not units: a character is worth the stage/speed multiplier of this run,
  // and less on replays of a 3-star lesson.
  const rec = prog.lessons[lesson.id];
  const mult = ticketMultiplier(stage.id, out.stars);
  const replayFactor = rec && rec.stars === 3 ? rates.typingMasteredFactor : 1;
  const factor = mult * replayFactor;
  const left = charsToNextTicket(prog.ticketUnits, rates.typingCharsPerTicket, factor);
  const replay = replayFactor < 1 ? ' on this lesson (replays count less)' : '';
  if (out.tickets >= 1) {
    if (!queued) return '<div class="ticketbox">Tickets could not be queued<small>This driver is not one of the hub\'s kids.</small></div>';
    return `<div class="ticketbox good" data-tickets>🎟️ +${plural(out.tickets)} on the way to the hub…<small>${left === null ? 'Replays of this lesson earn no more tickets' : left + ' more characters to the next one' + replay}<br>${worth(stage, out.stars, rates)}</small></div>`;
  }
  return `<div class="ticketbox">🎟️ ${left === null ? 'Replays of this lesson earn no tickets' : left + ' more correct characters to your next ticket' + replay}<small>${worth(stage, out.stars, rates)}</small></div>`;
}

// Why this run paid what it did: harder stages and more stars make characters worth more.
function worth(stage, stars, rates) {
  return `Each character scored ×${fmt(ticketMultiplier(stage.id, stars))} on this run (stage ${stage.id}, ${stars} star${stars === 1 ? '' : 's'}). ` +
    `${rates.typingCharsPerTicket} points make a ticket. Later stages and more stars score more.`;
}

export function showResults({ pid, lesson, stage, n, out, stats, prevBest, rates, hub, queued, sending }) {
  const kid = app.profile(pid);
  const prog = app.prog(pid);
  const stars = out.stars;
  const acc = Math.round(stats.accuracy * 100);
  const next = followingLesson(lesson.id);
  const canNext = stars >= 1 && next && isUnlocked(prog, next.id);
  const newBest = out.wpm > prevBest && prevBest > 0;
  const need = Math.ceil(0.6 * stage.targetWpm);

  const root = setView(`${pageHeader(kid)}
    <section class="panel results" aria-labelledby="rh">
      ${mascot(MOOD[stars], { size: 120, label: '' })}
      <h1 id="rh">${HEADLINE[stars]}</h1>
      <p class="muted">Lesson ${n}: ${e(lesson.title)}</p>
      ${starsHtml(stars, 3, 64)}
      <div class="bigstats">
        <div class="stat"><b>${out.wpm}</b><small>WPM</small></div>
        <div class="stat"><b>${acc}%</b><small>Accuracy</small></div>
      </div>
      <p class="muted">${stars === 0
        ? `You need ${need} WPM for 1 star (goal ${stage.targetWpm}). Give it another go!`
        : stars === 3 ? `You hit the goal of ${stage.targetWpm} WPM!`
          : `Goal: ${stage.targetWpm} WPM for 3 stars.`}${newBest ? ' <strong>New personal best!</strong>' : ''}</p>
      ${ticketBox({ out, hub, queued, rates, prog, lesson, stage })}
      <div class="actions">
        ${canNext ? `<a class="btn primary big" href="#/lesson/${e(pid)}/${next.id}">Next lesson</a>` : ''}
        <button class="btn ${canNext ? '' : 'primary'} big" data-again>Try again</button>
        <a class="btn ghost" href="#/k/${e(pid)}">Back to the path</a>
      </div>
    </section>`);

  // The results live on the lesson's own route, so a plain link to it would not fire hashchange.
  root.querySelector('[data-again]').addEventListener('click', () => app.go(`/lesson/${pid}/${lesson.id}`));

  sfx(stars ? 'finish' : 'wrong');
  if (stars >= 1) confetti({ count: stars * 50 + 20 });
  if (sending) {
    sending.then(ok => {
      const box = root.querySelector('[data-tickets]');
      if (!box) return;
      const small = box.querySelector('small').outerHTML;
      box.innerHTML = ok
        ? `🎟️ +${plural(out.tickets)} sent to the hub${small}`
        : `🎟️ +${plural(out.tickets)} saved${small.replace('<small>', '<small>Offline for now: they will be sent as soon as the hub is reachable. ')}`;
    });
  }
}
