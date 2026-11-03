# Turbo Keys: CLAUDE.md

A racing typing game for Nate's kids (Zyler and Kadyn). Structure and sync are copied
from Les Cartes de Mamou (`C:\dev\mamou-french`); read its `CLAUDE.md` for the long
version of anything below.

## Ground rules

- **No build step.** Plain ES modules loaded by `index.html`. Use relative URLs only, with no leading `/`, because it will be hosted on GitHub Pages under a sub-path.
- **Shared origin.** Every Pages app on `nssharpe.github.io` shares localStorage and the Cache API. All data lives under the single key `turbo-keys:v1` (`js/store.js`). Any service worker may only touch caches that start with `turbo-keys-`.
- **Light theme only** (`color-scheme: light`). Every text/background pair must pass WCAG AA (4.5:1 body, 3:1 large). Never put text on a same-or-similar colour. List the contrast ratios next to the tokens at the top of `css/app.css`.
- **Pure logic stays pure.** `store.js`, `sync.js` and `util.js` must not touch the DOM at import time, because `npm test` imports them in node. Unit tests never hit the network.
- **Never replace** a profile or progress object after load; `applyDoc` refills them in place because open screens hold references.

## Files

| File | What it does |
|---|---|
| `js/util.js` | Day maths, `uid`, `escapeHtml`, `shuffle`, `clamp`. Copied from Les Cartes. |
| `js/store.js` | Data model, `newProgress`, `migrate`, `loadDB`/`saveDB`, profile add/remove/reset. |
| `js/sync.js` | Pure three-way merge (`merge3`, `mergeProgress3`), `syncDoc`/`applyDoc`, family codes. |
| `js/cloud.js` | Firestore REST: pull, `merge3`, conditional PATCH (`currentDocument.updateTime`), retried on conflict. |
| `js/app.js` | Singleton `app`: `init`, `save`, `go`, `profile`, `prog`, `sync`, `joinFamily`; plus `startSyncLoop`. |
| `js/main.js` | Hash router; `#join=hub-...` links this device to the family. |
| `js/ui.js`, `js/fx.js` | Modals, stars, `setView`; confetti, toasts, floaters. |
| `js/screens/*` | One module per screen, exporting `render({pid, arg, params})` (may return a cleanup function). |
| `js/hub-client.js` | Not here yet; Task 4 adds a verbatim copy with a "keep identical" header. |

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
- **When it syncs:** 4 s after any `app.save()`, every 60 s while visible, and on visibility change or coming back online. Calm screens re-render when changes arrive; races and lessons don't.

## Testing

`npm test` runs node's built-in test runner over `tests/*.test.js`. For the UI, `python -m http.server 8781` (see `.claude/launch.json`) and click through; hard-reload while developing, since browsers cache ES modules.
