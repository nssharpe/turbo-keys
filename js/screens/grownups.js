// Grown-ups: rename the drivers, reset a driver's progress, switch sound, see the hub link.

import { app } from '../app.js';
import { setView, pageHeader, confirmModal, HUB_URL, e } from '../ui.js';
import { resetProgress } from '../store.js';
import { toast } from '../fx.js';

export function render() {
  const kids = app.db.profiles.map(p => `
    <div class="field">
      <label for="n-${e(p.id)}">${e(p.avatar)} Name</label>
      <input type="text" id="n-${e(p.id)}" data-name="${e(p.id)}" value="${e(p.name)}" maxlength="20" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
      <button class="btn red" data-reset="${e(p.id)}">Reset progress</button>
    </div>`).join('');
  const root = setView(`${pageHeader(null)}
    <section class="panel">
      <h1>Grown-ups</h1>
      <h2>Drivers</h2>
      ${kids}
      <p class="muted">Resetting wipes a driver's stars and lesson history on every linked device. Tickets already sent to the hub stay there.</p>
    </section>
    <section class="panel">
      <h2>Sound</h2>
      <label class="switch"><input type="checkbox" data-sound ${app.db.settings.sound ? 'checked' : ''}> Sound effects</label>
    </section>
    <section class="panel">
      <h2>Family hub</h2>
      <p>${app.db.hub ? 'This device is linked to the family hub, so starred lessons earn TV tickets.' : 'This device is not linked to the family hub yet. Open Turbo Keys from the hub to link it.'}</p>
      <a class="btn" href="${HUB_URL}">Open the hub</a>
    </section>
    <p class="foot"><a href="#/">Back</a></p>`);

  root.querySelectorAll('[data-name]').forEach(inp => {
    inp.addEventListener('change', () => {
      const p = app.profile(inp.dataset.name);
      const name = inp.value.trim();
      if (!p || !name) { inp.value = p ? p.name : ''; return; }
      p.name = name;
      app.save();
      toast('Name saved', { icon: '✅' });
    });
  });
  root.querySelector('[data-sound]').addEventListener('change', ev => {
    app.db.settings.sound = ev.target.checked;
    app.save();
  });
  root.querySelectorAll('[data-reset]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const p = app.profile(btn.dataset.reset);
      if (!p) return;
      const ok = await confirmModal(`Reset ${p.name}'s progress?`, `All of ${e(p.name)}'s stars and lesson history will be erased, and they'll take the qualifying lap again.`, { yes: 'Reset', no: 'Keep it', danger: true });
      if (!ok) return;
      resetProgress(app.db, p.id);
      app.save();
      toast(`${p.name}'s progress was reset`, { icon: '🔄' });
    });
  });
}
