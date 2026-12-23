# Billi Udd (बिल्ली उड़)

A free 3D flying cat game that runs in the browser, on phones and computers.

**Play:** https://billiudd.nickunjchopra.com

`npm install && npm run build` makes `dist/index.html`: the whole game in one file that also works offline.

**Deploys:** every push to `main` is tested, built and published by GitHub Actions (`.github/workflows/deploy.yml`). `npm run deploy` publishes from your computer instead, using the keys in `.env`.

**Controls:** touch: press and drag anywhere, or tap "Steering" on the menu for tilt (needs an https link). Computer: move the mouse, or use WASD (A/D also switch cats on the menu). Esc or P pauses.

**Change it:** edit `src/`, then `npm install` once and `npm run build`. `npm run dev` serves it at http://localhost:5173 and rebuilds on refresh.
Cats are in `src/cats.js`, flight feel in `src/flight.js`, terrain and colours in `src/world/terrain.js`.

**Options in the address:** `?q=low|med|high` fixes the graphics quality, `?debug` shows the frame rate, `?seed=123` picks a world.

**Tests:** `npm test`. Individually: `node --test test/flight.mjs test/pickups.mjs test/tilt.mjs`, `node test/world.mjs`, and `node test/controls.mjs` / `node test/tilt-browser.mjs` (need Playwright Chromium).
