# Turbo Keys: CLAUDE.md

A racing typing game for Nate's kids (Zyler and Kadyn). Live URL (once published): https://nssharpe.github.io/turbo-keys/ (open it from the hub as `#hub=<code>&kid=<kid>`). Structure and sync are copied
from Les Cartes de Mamou (`C:\dev\mamou-french`); read its `CLAUDE.md` for the long
version of anything below.

## Ground rules

- **No build step.** Plain ES modules loaded by `index.html`. Use relative URLs only, with no leading `/`, because it will be hosted on GitHub Pages under a sub-path.
- **Shared origin.** Every Pages app on `nssharpe.github.io` shares localStorage and the Cache API. All data lives under the single key `turbo-keys:v1` (`js/store.js`). There is **no service worker yet** (the app needs a connection the first time for fonts); if one is added it may only touch caches that start with `turbo-keys-`.
- **Light theme only** (`color-scheme: light`). Every text/background pair must pass WCAG AA (4.5:1 body, 3:1 large). Never put text on a same-or-similar color. List the contrast ratios next to the tokens at the top of `css/app.css`.
- **Pure logic stays pure.** `store.js`, `sync.js` and `util.js` must not touch the DOM at import time, because `npm test` imports them in node. Unit tests never hit the network.
- **Never replace** a profile or progress object after load; `applyDoc` refills them in place because open screens hold references.

## Files

| File | What it does |
|---|---|
| `js/util.js` | Day math, `uid`, `escapeHtml`, `shuffle`, `clamp`. Copied from Les Cartes. |
| `js/store.js` | Data model, `newProgress`, `migrate`, `loadDB`/`saveDB`, profile add/remove/reset. |
| `js/sync.js` | Pure three-way merge (`merge3`, `mergeProgress3`), `syncDoc`/`applyDoc`, family codes. |
| `js/cloud.js` | Firestore REST: pull, `merge3`, conditional PATCH (`currentDocument.updateTime`), retried on conflict. |
| `js/app.js` | Singleton `app`: `init`, `save`, `go`, `profile`, `prog`, `sync`, `joinFamily`; plus `startSyncLoop`. |
| `js/main.js` | Hash router. `#hub=<code>&kid=<kid>` (from the hub) and `#join=<code>` link this device to the family (`app.joinFamily`) and open that kid. Routes: `/`, `/k/<kid>` (path), `/lesson/<kid>/<id>`, `/placement/<kid>`, `/grownups`. Lesson and placement must keep matching `BUSY_ROUTE` in `app.js`. |
| `js/ui.js`, `js/fx.js` | Modals, SVG stars, `pageHeader`, `setView`; confetti, toasts, floaters. |
| `js/art.js`, `js/audio.js` | Mascot (race car), checkered flag, stars, hand diagram; soft WebAudio sounds (respect `settings.sound`). |
| `js/engine.js`, `js/curriculum.js`, `js/texts.js`, `js/keyboard.js` | Pure typing engine, the 12-stage lesson path (stages 9-12: long stories, tricky text, speed runs, marathons), authored text, key/finger map. |
| `js/pathlogic.js` | Which lessons are open (linear: a lesson opens when the previous has 1 star), totals. |
| `js/typingview.js` | The typing surface used by lessons and placement: text, keyboard, hands, keystroke capture, 3-2-1, pause on blur. |
| `js/hubtickets.js` | `awardTickets`, `applyLessonResult` (stars, units, ticket event), placement, cached hub rates, the outbox. |
| `js/screens/*` | One module per screen, exporting `render({pid, arg, params})` (may return a cleanup function). |
| `js/hub-client.js` | Verbatim copy of `nssharpe/family-hub` `js/hub-client.js` (first line says so). Never edit it here. |

## Data model (`turbo-keys:v1`)

```
{ v, profiles:[{id, name, avatar}], deletedProfiles:{id:ts},
  progress:{[pid]: Progress}, settings:{sound}, sync: null | {code, base, last}, hub: null | code }
Progress = { lessons:{[lessonId]:{stars, bestWpm, bestAcc, plays, lastTs}},
             placementDone, stageUnlocked, ticketUnits,
             stats:{charsTyped, lessonsDone, minutesTyped}, epoch }
```

- Seed profile ids are fixed (`zyler`, `kadyn`) so devices merge.
- `epoch` is set by a progress reset; the newest epoch wins outright in a merge.

## Tickets

- Event: `{ id: 'typing:<kid>:<ts>', kid, app: 'typing', tickets, ts, detail: 'Lesson 12 · 24 wpm' }`, queued in the hub-client outbox (`turbo-keys:outbox`) and flushed to `hubs/<code>/tickets`. The hub decides whether tickets count toward TV time.
- Units are the correct characters of a lesson that earned at least 1 star, times `ticketMultiplier(stage, stars)` in `engine.js` (+10% per stage after the first, so stage 8 = x1.7; x1.1 for 2 stars, x1.25 for 3), and x `typingMasteredFactor` when it already had 3 stars. The multiplier makes harder work pay more, like later AMC problems: a stage-1 lesson pays about 1 ticket, a stage-8 lesson at 3 stars about 4. Tickets are whole multiples of `typingCharsPerTicket`; the remainder stays in `ticketUnits`. Without a hub code (`db.hub`) nothing is awarded or banked.
- Rates come from the hub settings document, cached under `turbo-keys:hub-settings` (refreshed when a lesson opens); the defaults are 100 and 0.5.
- WPM is rounded once (`applyLessonResult`) before the stars are decided.
- Placement (first open per kid, 60 s of sentences): <10 WPM -> stage 1, 10-14 -> 2, 15-19 -> 4, 20-24 -> 6, 25+ -> 7. Earlier stages are marked 1 star; no tickets.

## Look

Racing / arcade: checkered strip, asphalt header with speed stripes, a race-car mascot, Russo One / Nunito / JetBrains Mono from Google Fonts. All colors are tokens at the top of `css/app.css` with their contrast ratios; recompute them when you change a token. Only one thing is highlighted as "next": the blue key (plus the Shift key when needed).

## Family sync (Firebase)

- **Project:** `sharpe-family`, Firestore `(default)`. Collection `typing/`, one document per family, keyed by the hub family code (`hub-xxxxx-xxxxx-xxxxx-xxxxx`). The document has `data` (the JSON from `syncDoc`), `v` and `updated`.
- **Merge rules (`js/sync.js`):**
  - Counters (`ticketUnits`, `stats.*`, per-lesson `plays`) use remote + (local - base), floored at 0.
  - Per lesson: `stars`, `bestWpm`, `bestAcc`, `lastTs` take the max.
  - `stageUnlocked` is the max; `placementDone` is OR.
  - Profile `name`/`avatar`: the side that changed wins, local wins a tie.
  - Removed profiles leave a tombstone in `deletedProfiles`.
  - `db.sync.base` is the last synced document. Without a base (first join), counters add and bests take the max.
- **Not synced:** `settings` (sound), `hub`, `sync`.
- **When it syncs:** 4 s after any `app.save()`, every 60 s while visible, and on visibility change or coming back online. Calm screens re-render when changes arrive; a lesson, its results and the placement test never do (`BUSY_ROUTE` in `js/app.js`). A freshly linked device waits (up to 8 s, with a "Loading your progress…" screen) for its first sync before choosing placement or the path.
- **Firestore rules** live in the family hub repo (`family-hub/firestore.rules`), not here: `typing/{code}` get/create/update only, `hubs/{code}/tickets/{id}` create-only. Redeploy them from there.
- **Tickets delivery:** failed sends stay in the outbox and are retried every 60 s while visible, on visibility change, when the browser comes online, at startup and at the next lesson finish (`app.flushTickets`).

## Testing

`npm test` runs node's built-in test runner over `tests/*.test.js`. For the UI, `python -m http.server 8781` (see `.claude/launch.json`) and click through; hard-reload while developing, since browsers cache ES modules.
