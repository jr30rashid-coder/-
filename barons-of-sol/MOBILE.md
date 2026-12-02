# Playing Barons of Sol on a phone

The game shipped with the rules in Python and a front end that only showed
`server online`. That is fine on a laptop with a dev server, but a phone has
no Python, no `localhost`, and often no signal. This build moves the turn
loop into the browser so a phone can deal, play, and finish a whole game
with no server at all.

## What is new

| Path | What it does |
|---|---|
| `frontend/src/game/engine/movement.ts` | Where a roll lands; a port of `backend/movement.py` |
| `frontend/src/game/engine/fuel.ts` | Pellet prices and the low-tank takeover; a port of `backend/fuel.py` |
| `frontend/src/game/engine/turn.ts` | One turn end to end; a port of `backend/turn.py` |
| `frontend/src/game/engine/storage.ts` | The local save (`localStorage`, versioned) |
| `frontend/src/game/ui/*.svelte` | Phone UI: play screen, orbit chart, title deeds, bottom sheets, dice |
| `frontend/src/game/ui/OrbitMap.svelte` | All 91 spaces on one dial, picked by angle |
| `frontend/src/game/ui/DeedCard.svelte` | The title deed: band, price, rent ladder, pellet column |
| `frontend/src/game/app.css` | Design tokens, safe areas, touch sizing |
| `frontend/public/manifest.webmanifest`, `public/sw.js`, `public/icons/` | Installable, offline app shell |
| `frontend/tests/engine.test.ts` | The same numbers the Python suite checks |
| `frontend/tests/playout.test.ts` | Seeded random games, invariants held |
| `frontend/tests/ui.test.ts` | Mounts the app in jsdom and plays a turn |
| `frontend/tests/differential.test.ts` | Optional replay against a Python trace |
| `scripts/make-icons.py` | Draws the PNG icons with the standard library |
| `scripts/differential_playout.py` | Writes the Python reference trace |

`backend/` is untouched. The Python engine is still the reference
implementation and its 100 tests still pass.

## Running it

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, also bound to 0.0.0.0 for a phone on the same wifi
```

Production build:

```bash
npm run build      # frontend/dist/index.html, assets/, icons/, sw.js, manifest.webmanifest
npm run preview
```

The build root is now `src/game`, so `dist/index.html` sits at the site root
instead of `dist/src/game/index.html`. `deploy.yaml` already syncs
`frontend/dist` to the bucket, so nothing else changes there. The API is not
required to play; `/api` stays available for a future sync layer.

## Installing on the phone

- **Android / Chrome:** open the site, menu ⋮ → *Add to Home screen* (or the
  in-game *Menu → Install* button when the browser offers a prompt).
- **iPhone / Safari:** Share → *Add to Home Screen*. The icon and title come
  from the manifest and the `apple-*` meta tags.

Once installed it opens full screen, without browser chrome, and keeps its
own save.

## What the UI assumes about phones

- **One hand, thumbs at the bottom.** Roll and end-turn are a 52px button in
  the dock; every other control is at least 40–46px tall.
- **No hover.** Pressed states only, `touch-action: manipulation`, no
  double-tap zoom, and the text inputs use 16px so iOS does not zoom the page
  when a name field is focused.
- **Notches and rounded corners.** `viewport-fit=cover` plus
  `env(safe-area-inset-*)` on the header, dock, sheets, and setup screen.
- **Tall and short screens.** The middle area scrolls; the dock is pinned.
  Landscape phones get a two-column layout (`1fr 330px`) so the space card and
  the dice are both visible without scrolling.
- **The board is the screen.** The play screen is a turn ribbon (whose turn,
  in colour), the orbit dial filling the middle, an info bar for whatever
  space the dial points at, and the dock. Nothing scrolls: the dial shrinks to
  fit whatever height the dock leaves, so it works from a 667px iPhone SE up.
- **The orbit chart.** All 91 spaces sit on a dial in flight order. Tapping
  anywhere on the ring selects the nearest space by angle, so every dot has a
  thumb-sized target; arrow keys walk the ring; owned spaces are ringed in the
  owner's colour. The info bar under it reads price, the rent a visitor pays
  right now, and the pellet price, and a ship button snaps the view back. The
  "Map" chip opens the same dial full-screen with the group legend and the
  full title-deed card.
- **Labels are labels.** Card captions come from a dedicated `label.*` key
  set, never from sentence keys such as `space.price` ("Price {price}"), and a
  test fails the build if an unfilled `{placeholder}` ever reaches the screen.
- **Feedback without words.** A hand-off banner names the next player when the
  turn passes, credit changes flash beside the total, and the pellet gauge has
  a level bar.
- **System settings.** `prefers-reduced-motion` turns off the dice tumble and
  the sheet animation; `prefers-color-scheme` is irrelevant because the game
  is a dark table by design.
- **Arabic first-class.** The UI is bilingual (English and العربية) with a
  full RTL layout; proper nouns (Credits, Fusion pellets, The Syndicate, and
  the flight map's names) stay exactly as `board.json` spells them. Numbers
  stay Latin in both languages so prices line up with the board.
- **No images to download.** The planet icon, node glyphs, and dice are SVG
  or CSS. The only binaries are the five PNG icons.

## Offline and privacy

The rules, the map, and the save all live on the device. The service worker
caches the shell and hashed assets, so a second visit works with the radio
off. There is no account, no analytics, and no network call in the game path;
`localStorage` holds `barons-of-sol/save/v1` and `barons-of-sol/lang` only.

The save is written after every resolved action, so locking the phone or
killing the browser does not lose the game. *Menu → New game* deletes it.

## Rules coverage

Ported and playable: roll, gravity wells and pull-wells, branch choices,
Earth pass/land bonuses, Trader Station bonuses, free fuel-station tokens,
buy and decline, rent by group size, fuel prices (Syndicate, owner, free),
refuel, buying and placing stations, the low-tank takeover, debt settlement
by selling tokens then deeds, bankruptcy, stranding, elimination, and the
last-player-wins ending.

Two deliberate limits, both documented in the code:

1. **Solar Flare.** `backend/turn.py` stops on `solar_flare` because the card
   deck is a later slice. A phone game cannot stop, so doubles show a card
   panel stating the documented part — the ship stays put, no bonus, no rent —
   and the turn passes. No card effects are invented.
2. **No server sync yet.** This build is pass-and-play on one phone. The API
   still answers `/api/health` and `/api/config`; wiring the shared table is
   the next step, and the state shape is already plain JSON for it.

## Tests

```bash
cd frontend
npm run check      # svelte-check: 0 errors, 0 warnings
npm test           # vitest: engine, board, playouts, UI smoke
```

The port was checked against the Python engine state for state: 25 seeded
games, 3,237 states, including debts, takeovers, and eliminations.

```bash
PYTHONPATH=backend python3 scripts/differential_playout.py /tmp/trace.json 25
cd frontend && DIFFERENTIAL_TRACE=/tmp/trace.json npx vitest run tests/differential.test.ts
```

That suite skips itself when `DIFFERENTIAL_TRACE` is unset, so CI needs no
Python for it (the Python suite runs separately in `test.yaml`).
