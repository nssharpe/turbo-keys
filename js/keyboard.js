// US QWERTY layout and finger map. Pure data + helpers, no DOM.

export const ROWS = [
  '1234567890-',
  'qwertyuiop',
  "asdfghjkl;'",
  'zxcvbnm,./',
];

// Characters typed with Shift, mapped to the unshifted key on the same cap.
export const SHIFTED = { '!': '1', '?': '/', ':': ';', '"': "'" };

// Which finger presses each unshifted key. Left hand: pinky, ring, middle, index (two columns).
const FINGER_KEYS = {
  'L-pinky': '1qaz',
  'L-ring': '2wsx',
  'L-middle': '3edc',
  'L-index': '45rtfgvb',
  'R-index': '67yuhjnm',
  'R-middle': '8ik,',
  'R-ring': '9ol.',
  'R-pinky': "0p;/'-",
};

const BASE_FINGER = {};
for (const [finger, keys] of Object.entries(FINGER_KEYS)) {
  for (const k of keys) BASE_FINGER[k] = finger;
}

// The unshifted key you press for a character ('A' -> 'a', '?' -> '/', 'a' -> 'a').
export function baseKey(ch) {
  if (SHIFTED[ch]) return SHIFTED[ch];
  if (ch.length === 1 && ch >= 'A' && ch <= 'Z') return ch.toLowerCase();
  return ch;
}

export function needsShift(ch) {
  return ch in SHIFTED || (ch.length === 1 && ch >= 'A' && ch <= 'Z');
}

// FINGER[char] is the finger that presses the character's own key. Uppercase and shifted
// symbols map to the same finger as their base key. Space is the thumb.
export const FINGER = { ' ': 'thumb' };
for (const k of Object.keys(BASE_FINGER)) FINGER[k] = BASE_FINGER[k];
for (const k of 'abcdefghijklmnopqrstuvwxyz') FINGER[k.toUpperCase()] = BASE_FINGER[k];
for (const [sym, base] of Object.entries(SHIFTED)) FINGER[sym] = BASE_FINGER[base];

// The pinky that holds Shift: the one on the opposite hand from the character's finger.
// Returns null when no Shift is needed.
export function shiftFinger(ch) {
  if (!needsShift(ch)) return null;
  const f = FINGER[ch];
  return f.startsWith('L-') ? 'R-pinky' : 'L-pinky';
}

// Is this keydown a browser/OS shortcut (Ctrl+T, Cmd+R, Alt+Left...) rather than typing?
// AltGr reports ctrlKey && altKey on Windows, so that pair counts as typing.
export function isBrowserShortcut(ev) {
  if (ev.metaKey) return true;
  if (ev.ctrlKey && ev.altKey) return false;
  return !!(ev.ctrlKey || ev.altKey);
}

// Characters that arrived in an input element since we last looked: dead keys (US-International
// ' and "), IME and soft keyboards deliver text through `input` events instead of a usable
// keydown `key`. Only text appended to what was already taken counts; a deletion or a
// replacement (autocorrect) adds nothing, so nothing is counted twice.
export function newChars(prev, value) {
  const before = prev || '';
  const now = value || '';
  return now.length > before.length && now.startsWith(before) ? now.slice(before.length) : '';
}
