# Billi Udd (बिल्ली उड़)

A free 3D flying cat game that runs in the browser, on phones and computers.

**Play:** https://billiudd.nickunjchopra.com

`npm install && npm run build` makes `dist/index.html`: the whole game in one file that also works offline.

**Deploys:** Cloudflare Pages (project `billi-udd`) watches this repo. Every push to `main` runs `npm test && npm run build` and publishes `dist` if both pass.

**Controls:** touch: press and drag anywhere, or tap "Steering" on the menu for tilt (needs an https link). Computer: move the mouse, or use WASD (A/D also switch cats on the menu). Esc or P pauses.

**Change it:** edit `src/`, then `npm install` once and `npm run build`. `npm run dev` serves it at http://localhost:5173 and rebuilds on refresh.
Cats are in `src/cats.js`, flight feel in `src/flight.js`, terrain and colours in `src/world/terrain.js`.

**Options in the address:** `?q=low|med|high` fixes the graphics quality, `?debug` shows the frame rate, `?seed=123` picks a world.

**Tests:** `npm test`. Individually: `node --test test/flight.mjs test/pickups.mjs test/tilt.mjs test/stick.mjs`, `node test/world.mjs`, and `node test/controls.mjs` / `node test/tilt-browser.mjs` / `node test/fullscreen.mjs` (need Playwright Chromium).

## Reels

`npm run reels` makes ready-to-post Instagram Reels (1080x1920, 15 s, with text and sound) plus a cover picture for each, in `reels/out/`. It draws every frame offline, so a slow computer only takes longer. Needs Playwright Chromium and `ffmpeg`.

- `npm run reels -- laddu chomu` renders just those; `npm run reels -- --list` shows them all.
- `--preview` quick small version for checking the text. `--hook="your line"` replaces the first caption.
- `--fresh` finds a new world and flight. `--scout=20` only tries 20 worlds and reports the best seed.
- Also: `--seed=N`, `--fps=60`, `--jobs=N`, `--silent`.

Per reel you can also set `"biome"` (`meadow`, `lakes`, `autumn`, `desert`, `snow`: the whole reel happens there), `"tour": [biomes]` (hard cuts with a name label), and `"cta"` / `"bio"` for the end card. A biome reel's spot comes from its seed, so after the world changes, re-scout: `npm run reels -- kamal --scout=24`, then put the best seed in `reels/reels.json`. `"skim": n` aims the dips n metres above the ground (kamal uses -20 to hug the water).

Text, cats, time of day and seeds are in `reels/reels.json`; `*word*` turns a word gold. Plain text only, no emoji. If you change a seed, check the golden caption still lines up with a golden ring (`--scout=1 --seed=N` prints the times).
