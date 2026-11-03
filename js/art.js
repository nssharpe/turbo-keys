// Inline SVG: the Turbo mascot (a little race car with a goggled driver), the checkered flag,
// stars, and the hand diagram. Colours here are art, not text; text contrast lives in the CSS.

const INK = '#12172B';

// moods: happy | wow | sad | cool
export function mascot(mood = 'happy', { size = 96, label = 'Turbo the race car' } = {}) {
  const mouth = {
    happy: '<path d="M79 35 q7 8 14 0" fill="none" stroke="#12172B" stroke-width="2.5" stroke-linecap="round"/>',
    wow: '<ellipse cx="86" cy="38" rx="4" ry="5" fill="#12172B"/>',
    sad: '<path d="M79 41 q7 -8 14 0" fill="none" stroke="#12172B" stroke-width="2.5" stroke-linecap="round"/>',
    cool: '<path d="M79 37 h14" fill="none" stroke="#12172B" stroke-width="2.5" stroke-linecap="round"/>',
  }[mood] || '';
  const eyes = mood === 'sad'
    ? '<circle cx="78" cy="25" r="3" fill="#12172B"/><circle cx="96" cy="25" r="3" fill="#12172B"/>'
    : '<circle cx="79" cy="24" r="3.4" fill="#12172B"/><circle cx="96" cy="24" r="3.4" fill="#12172B"/><circle cx="80.2" cy="22.8" r="1.1" fill="#fff"/><circle cx="97.2" cy="22.8" r="1.1" fill="#fff"/>';
  return `<svg class="mascot" viewBox="0 0 170 100" width="${size}" height="${size * 100 / 170}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
  <g stroke="#FFD21F" stroke-width="4" stroke-linecap="round"><path d="M4 50h22M8 62h26M2 74h20"/></g>
  <path d="M38 40 h24 l8 -10 h28 l4 10 h28 q16 0 16 16 v14 h-112 v-14 q0 -16 4 -16z" fill="#C8171E" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M44 42 h104" stroke="#fff" stroke-width="5"/>
  <rect x="136" y="26" width="26" height="6" rx="2" fill="${INK}"/><rect x="144" y="30" width="4" height="14" fill="${INK}"/>
  <circle cx="87" cy="30" r="22" fill="#fff" stroke="${INK}" stroke-width="3"/>
  <path d="M66 24 q21 -22 42 0" fill="#FFD21F" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
  <rect x="68" y="16" width="38" height="14" rx="7" fill="#fff" stroke="${INK}" stroke-width="3"/>
  ${eyes}${mouth}
  <circle cx="117" cy="62" r="9" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
  <path d="M112 62h10" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>
  <g><circle cx="52" cy="76" r="15" fill="${INK}"/><circle cx="52" cy="76" r="6.5" fill="#E8ECF8"/>
  <circle cx="128" cy="76" r="15" fill="${INK}"/><circle cx="128" cy="76" r="6.5" fill="#E8ECF8"/></g>
</svg>`;
}

export function checkeredFlag(size = 40) {
  let squares = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) if ((r + c) % 2 === 0) squares += `<rect x="${8 + c * 6}" y="${4 + r * 6}" width="6" height="6" fill="${INK}"/>`;
  return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><path d="M6 4v42" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><rect x="8" y="4" width="36" height="24" fill="#fff"/>${squares}<rect x="8" y="4" width="36" height="24" fill="none" stroke="${INK}" stroke-width="2"/></svg>`;
}

export function starSvg(on, size = 40) {
  const fill = on ? '#FFD21F' : '#E4E8F4';
  const stroke = on ? INK : '#6A7391';
  return `<svg class="star-svg ${on ? 'on' : 'off'}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="M12 2.6l2.9 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.5 6.1 20.8l1.2-6.6L2.4 9.6l6.7-.9z" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

export const FINGER_NAMES = {
  'L-pinky': 'left pinky', 'L-ring': 'left ring finger', 'L-middle': 'left middle finger', 'L-index': 'left index finger',
  'R-index': 'right index finger', 'R-middle': 'right middle finger', 'R-ring': 'right ring finger', 'R-pinky': 'right pinky',
  thumb: 'thumb',
};

// Two hands. `active` is the finger that presses the key, `shift` the pinky that holds Shift.
export function handSvg(active, shift) {
  // One hand drawn as a left hand; the right hand is its mirror image.
  const fingers = [
    ['pinky', 12, 40, 18], ['ring', 34, 22, 20], ['middle', 57, 12, 20], ['index', 80, 24, 20],
  ];
  const hand = (side) => {
    const parts = fingers.map(([name, x, y, w]) => {
      const id = `${side}-${name}`;
      const cls = `fg f-${name}${id === active ? ' on' : ''}${id === shift ? ' sh' : ''}`;
      return `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${86 - y}" rx="9"/>`;
    }).join('');
    const th = `<rect class="fg f-thumb${active === 'thumb' ? ' on' : ''}" x="100" y="58" width="18" height="40" rx="9" transform="rotate(-38 109 78)"/>`;
    return `${parts}<rect class="palm" x="8" y="66" width="104" height="38" rx="16"/>${th}`;
  };
  return `<svg class="hands" viewBox="0 0 300 110" role="img" aria-label="${active ? 'Use your ' + FINGER_NAMES[active] : 'Hands on the home row'}">
  <g>${hand('L')}</g>
  <g transform="translate(300 0) scale(-1 1)">${hand('R')}</g>
</svg>`;
}
