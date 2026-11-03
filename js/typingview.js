// The typing surface shared by lessons and the placement test: the text, the track, the
// on-screen keyboard and hands, and the keystroke capture. It owns the clock rules:
//   - the run is created only when the lesson really starts (after the 3-2-1),
//   - a blur or a hidden tab pauses it ("Paused — click to keep going"),
//   - only printable keys reach the engine, auto-repeat is ignored,
//   - every stats call passes `now`.

import { createRun, press, pause, resume, runStats } from './engine.js';
import { ROWS, FINGER, baseKey, shiftFinger, isBrowserShortcut, newChars } from './keyboard.js';
import { mascot, handSvg, FINGER_NAMES } from './art.js';
import { sfx } from './audio.js';
import { escapeHtml as e } from './util.js';

const now = () => performance.now();
const HOME_BUMPS = new Set(['f', 'j']);

function keyHtml(k) {
  const f = FINGER[k];
  const cls = ['key', f ? 'f-' + f.split('-').pop() : '', HOME_BUMPS.has(k) ? 'bump' : ''].join(' ');
  return `<div class="${cls}" data-k="${e(k)}">${e(k)}</div>`;
}

function keyboardHtml() {
  const rows = ROWS.map((r, i) => {
    let inner = [...r].map(keyHtml).join('');
    if (i === 3) inner = `<div class="key wide" data-k="shiftL">Shift</div>${inner}<div class="key wide" data-k="shiftR">Shift</div>`;
    return `<div class="row r${i}">${inner}</div>`;
  });
  rows.push('<div class="row r4"><div class="key space" data-k=" ">space</div></div>');
  return `<div class="kbd" aria-hidden="true">${rows.join('')}</div>`;
}

function wordsHtml(text) {
  const groups = text.match(/\S+\s*|\s+/g) || [];
  let i = 0;
  return groups.map(g => `<span class="w">${[...g].map(c => `<span class="ch" data-i="${i++}">${e(c)}</span>`).join('')}</span>`).join('');
}

function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Mount the typing surface into `host`.
 *   titleHtml  left side of the top row (already escaped)
 *   text       what to type
 *   limitMs    0 for "until the text is done", else a timed run (the placement test)
 *   onFinish(stats, run)  called once, synchronously, the moment the run ends (record the result there;
 *                         the caller may delay showing its results screen)
 * Returns { destroy() }, which also stops the timers and listeners.
 */
export function mountTyping(host, { titleHtml, text, limitMs = 0, onFinish }) {
  host.innerHTML = `
    <div class="race-top">
      <div class="who">${titleHtml}</div>
      <div class="stats">
        <div class="stat"><b data-wpm>–</b><small>WPM</small></div>
        ${limitMs ? `<div class="stat"><b data-time>${clock(limitMs)}</b><small>Time</small></div>` : ''}
      </div>
    </div>
    <div class="track" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <div class="fill"></div><div class="car">${mascot('happy', { size: 44, label: '' })}</div>
    </div>
    <div class="textwrap">
      <div class="textbox${text.length > 200 ? ' scroll' : ''}" aria-label="Text to type">${wordsHtml(text)}</div>
      <input class="cap" type="text" aria-label="Type here" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">
      <div class="overlay" role="button" tabindex="-1"></div>
    </div>
    <p class="capslock" role="status" hidden>Caps Lock is on. Press it to turn it off.</p>
    <div class="guide">
      ${keyboardHtml()}
      <div class="hand-slot"></div>
      <p class="finger-label"></p>
    </div>`;

  const $ = s => host.querySelector(s);
  const input = $('.cap');
  const box = $('.textbox');
  const overlay = $('.overlay');
  const spans = [...host.querySelectorAll('.ch')];
  const wpmEl = $('[data-wpm]');
  const timeEl = $('[data-time]');
  const track = $('.track');
  const fill = $('.fill');
  const car = $('.car');
  const capsEl = $('.capslock');
  const handSlot = $('.hand-slot');
  const fingerLabel = $('.finger-label');
  const keyEls = new Map([...host.querySelectorAll('.key')].map(k => [k.dataset.k, k]));

  let state = 'ready'; // ready | count | run | paused | done
  let run = null;
  let painted = 0;
  const timers = [];
  let ticker = null;
  let badTimer = null;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const clearTimers = () => { timers.splice(0).forEach(clearTimeout); };

  const READY = '<span>Ready? Click here or press Space</span><small>Rest your fingers on the home row. F and J have little bumps.</small>';
  const PAUSED = '<span>Paused — click to keep going</span><small>(or press Space)</small>';
  const showOverlay = html => { overlay.innerHTML = html; overlay.hidden = false; };
  const hideOverlay = () => { overlay.hidden = true; };

  // What to show for the next character: the key, the Shift key, the hands, the words.
  function guide(ch) {
    for (const k of keyEls.values()) k.classList.remove('next', 'shiftnext');
    if (ch === undefined) { handSlot.innerHTML = handSvg(null, null); fingerLabel.textContent = ''; return; }
    const keyEl = keyEls.get(baseKey(ch));
    if (keyEl) keyEl.classList.add('next');
    const sf = shiftFinger(ch);
    if (sf) keyEls.get(sf.startsWith('L-') ? 'shiftL' : 'shiftR')?.classList.add('shiftnext');
    const f = FINGER[ch];
    handSlot.innerHTML = handSvg(f, sf);
    fingerLabel.innerHTML = f
      ? `Next: <strong>${e(ch === ' ' ? 'space' : ch)}</strong> — use your <strong>${FINGER_NAMES[f]}</strong>${sf ? `<span class="sh">Hold Shift with your ${FINGER_NAMES[sf]}</span>` : ''}`
      : '';
  }

  function paint() {
    const pos = run ? run.pos : 0;
    while (painted < pos) spans[painted++].className = 'ch done';
    const cur = spans[pos];
    if (cur) {
      cur.className = 'ch cur';
      if (box.classList.contains('scroll')) box.scrollTop = Math.max(0, cur.offsetTop - 60);
    }
    const p = Math.min(1, pos / text.length);
    fill.style.width = `${p * 100}%`;
    car.style.left = `calc((100% - 72px) * ${p})`;
    track.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    guide(text[pos]);
  }

  function flashBad() {
    const cur = spans[run.pos];
    if (!cur) return;
    cur.classList.remove('bad');
    void cur.offsetWidth; // restart the shake
    cur.classList.add('bad');
    clearTimeout(badTimer);
    badTimer = setTimeout(() => cur.classList.remove('bad'), 260);
  }

  function tick() {
    if (state !== 'run') return;
    const st = runStats(run, now());
    wpmEl.textContent = st.ms >= 3000 ? String(Math.round(st.wpm)) : '–';
    if (limitMs) {
      timeEl.textContent = clock(limitMs - st.ms);
      if (st.ms >= limitMs) finish(true);
    }
  }

  function finish(timedOut) {
    if (state === 'done') return;
    if (timedOut) {
      // A timed run ends exactly when its active time reaches the limit.
      run.done = true;
      run.finishedAt = run.startedAt + run.pausedMs + limitMs;
    }
    state = 'done';
    clearInterval(ticker);
    paint();
    const stats = runStats(run, run.finishedAt);
    wpmEl.textContent = String(Math.round(stats.wpm));
    if (limitMs) timeEl.textContent = '0:00';
    onFinish(stats, run);
  }

  function begin() {
    if (state !== 'ready') return;
    state = 'count';
    input.focus();
    let n = 3;
    const step = () => {
      if (state !== 'count') return;
      if (n > 0) {
        showOverlay(`<span class="count">${n}</span>`);
        sfx('tick');
        n--;
        later(step, 750);
      } else {
        showOverlay('<span class="count">GO!</span>');
        sfx('go');
        run = createRun(text, now()); // the clock starts here, not when the screen opened
        state = 'run';
        paint();
        input.focus();
        later(hideOverlay, 350);
        ticker = setInterval(tick, 200);
      }
    };
    step();
  }

  function pauseNow() {
    if (state === 'run') {
      pause(run, now());
      state = 'paused';
      showOverlay(PAUSED);
    } else if (state === 'count') {
      clearTimers();
      state = 'ready';
      showOverlay(READY);
    }
  }

  function resumeNow() {
    if (state !== 'paused') return;
    resume(run, now());
    state = 'run';
    hideOverlay();
    input.focus();
  }

  function updateCaps(ev) {
    try { capsEl.hidden = !(ev.getModifierState && ev.getModifierState('CapsLock')); } catch { /* unsupported */ }
  }

  // One typed character, from a keydown or (for dead keys / IME / soft keyboards) from an input event.
  function typeChar(ch, repeat) {
    if (state !== 'run') return;
    const r = press(run, ch, now(), { repeat });
    if (r === 'ok') paint();
    else if (r === 'wrong') { flashBad(); sfx('wrong'); }
    else if (r === 'done') finish(false);
  }

  const FALLBACK_KEYS = new Set(['Dead', 'Unidentified', 'Process']);
  let taken = ''; // how much of input.value (a composition in progress) has already been typed

  input.addEventListener('keydown', ev => {
    updateCaps(ev);
    if (isBrowserShortcut(ev)) return; // browser shortcuts stay the browser's (AltGr is typing)
    const k = ev.key;
    // US-International ' and " arrive as 'Dead' and Android keyboards as 'Unidentified'/'Process':
    // leave them alone; the character comes through the input event below.
    if (FALLBACK_KEYS.has(k)) return;
    const printable = k.length === 1; // ' ' counts; Shift, Backspace, Enter, Tab, arrows don't
    if (printable || k === 'Enter' || k === 'Backspace') ev.preventDefault(); // so no input event follows
    if ((state === 'ready' || state === 'paused') && (k === ' ' || k === 'Enter')) {
      if (state === 'ready') begin(); else resumeNow();
      return;
    }
    if (printable) typeChar(k, ev.repeat);
  });

  // Text that did not come from a handled keydown: composed characters, soft keyboards. Pastes and
  // other edits are ignored. Each new character is typed once.
  input.addEventListener('input', ev => {
    const kind = ev.inputType || '';
    let chars = '';
    if (kind === 'insertCompositionText') { chars = newChars(taken, input.value); taken = input.value; }
    else if (kind === 'insertText' || kind === '') {
      chars = typeof ev.data === 'string' && ev.data ? ev.data : newChars(taken, input.value);
      input.value = '';
      taken = '';
    } else { input.value = ''; taken = ''; }
    for (const ch of chars) typeChar(ch, false);
  });
  input.addEventListener('compositionend', () => { input.value = ''; taken = ''; });
  input.addEventListener('keyup', updateCaps);
  input.addEventListener('blur', pauseNow);

  const onVis = () => { if (document.visibilityState === 'hidden') pauseNow(); };
  window.addEventListener('blur', pauseNow);
  document.addEventListener('visibilitychange', onVis);

  // "(or press Space)": while paused (or before the start) Space works even if focus drifted to the
  // page itself, as long as it isn't on some other control.
  const onDocKey = ev => {
    if (ev.target !== document.body && ev.target !== document.documentElement) return;
    if (ev.key !== ' ' && ev.key !== 'Enter') return;
    if (state === 'paused') { ev.preventDefault(); input.focus(); resumeNow(); }
    else if (state === 'ready') { ev.preventDefault(); input.focus(); begin(); }
  };
  document.addEventListener('keydown', onDocKey);

  // Clicks must not steal focus from the keystroke catcher; they just start or resume.
  const wrap = $('.textwrap');
  wrap.addEventListener('mousedown', ev => ev.preventDefault());
  $('.guide').addEventListener('mousedown', ev => ev.preventDefault());
  wrap.addEventListener('click', () => {
    input.focus();
    if (state === 'ready') begin();
    else if (state === 'paused') resumeNow();
  });

  showOverlay(READY);
  paint();
  input.focus();

  return {
    destroy() {
      clearTimers();
      clearInterval(ticker);
      clearTimeout(badTimer);
      window.removeEventListener('blur', pauseNow);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('keydown', onDocKey);
      state = 'done';
    },
  };
}
