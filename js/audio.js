// Soft sound effects with WebAudio. Nothing plays unless settings.sound is on, and any failure
// (no AudioContext, autoplay rules) is silently ignored.

import { app } from './app.js';

let ctx = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, start, dur, { type = 'sine', gain = 0.05 } = {}) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  wrong: () => tone(196, 0, 0.16, { type: 'triangle', gain: 0.045 }), // a soft low blip
  tick: () => tone(660, 0, 0.08),
  go: () => tone(990, 0, 0.22, { type: 'triangle', gain: 0.06 }),
  star: () => { tone(660, 0, 0.14); tone(880, 0.1, 0.18); },
  finish: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.22, { type: 'triangle', gain: 0.06 })); },
};

export function sfx(name) {
  try {
    if (!app.db || !app.db.settings.sound) return;
    SOUNDS[name]();
  } catch { /* sound is optional */ }
}
