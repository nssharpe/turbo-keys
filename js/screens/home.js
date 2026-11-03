// Placeholder home screen. Task 4 replaces this with the real garage / track screens.

import { app } from '../app.js';
import { setView, e } from '../ui.js';

export function render() {
  const kids = app.db.profiles.map(p => `<li>${e(p.avatar)} ${e(p.name)}</li>`).join('');
  setView(`<h1>Turbo Keys</h1><p class="muted">Racing typing, coming soon.</p><ul class="kids">${kids}</ul>`);
}
