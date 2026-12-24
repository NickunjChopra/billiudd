# Billi Udd: build spec

A free in-browser 3D game. A cartoon cat flies forever over an endless, varied world. You only steer.
Must run smoothly in Chrome on a mid-range Android phone, portrait first, landscape and desktop too.

**Art direction:** cosy, storybook, fully toon. Pastel skies, saturated soft greens, chunky rounded shapes, warm
dark-brown outlines (`#4a2f2a`) on the cat only. Everything is original and generated in code: no external assets,
no network requests at runtime.

## Tech
- Vanilla ES modules, `three` from npm (`import * as THREE from 'three'`, addons from `three/addons/...`). No other runtime deps.
- `node build.mjs` bundles `src/main.js` + CSS + fonts into one `dist/index.html`. `--entry=` and `--out=` build test pages
  (use `.tmp/<yourname>/` for test entries and output; never leave test files in `src/`).
- `node test/shot.mjs <html> <outPrefix> [--desktop] [--query=] [--steps=json]` screenshots in headless Chromium and prints
  console errors. **Look at your screenshots with the Read tool and iterate until they look good.** Software GL is slow, ignore fps.
- Touch only the files you own. Do not run npm install.

## Conventions
- 1 unit = 1 m, Y up. Yaw 0 faces **-Z**. forward = (-sin(yaw)cos(pitch), sin(pitch), -cos(yaw)cos(pitch)).
- Water surface is y = 0. Terrain below 0 is lake/sea bed.
- The player can be 500 km from the origin: put all geometry in chunk-local coordinates and position the parent object.
  Never use raw world positions in shaders without wrapping: pass wrapped offsets computed in JS as uniforms.
- No per-frame allocations in update paths (reuse vectors). Dispose of GPU resources that are dropped.
- `quality` is `'low' | 'med' | 'high'`.
- Whole-frame budget on a phone: under 220 draw calls, under 350k triangles. No shadow maps, no post-processing.
- `WebGLRenderer` output is sRGB, no tone mapping. Colours are authored as sRGB hex through THREE.Color.
  Raw ShaderMaterials must `#include <colorspace_fragment>` at the end.

## Module contracts

### `src/cats.js` (owner: CATS)
```js
export const CATS = [ { id, name, blurb, color } x3 ];   // color = css accent
export function createCat(id) -> {
  group,                 // THREE.Group facing -Z, origin at body centre, about 2.6 m long, 1.6 m wide
  update(dt, state),     // state: { t, steerX:-1..1, pitch, speed01:0..1, tumble:0..1, happy:0..1, mode:'fly'|'pose' }
  dispose()
}
```
- Cats: `laddu` "Laddu", chubby orange tabby (darker stripes on back, head and tail, cream belly and muzzle), little red cape that flutters;
  `jamun` "Jamun", sleek tuxedo (near-black blue-grey, white socks, chest and muzzle), teal scarf with two trailing ends and a small bow tie;
  `barfi` "Barfi", fluffy calico (cream with orange and dark-brown patches, fluffy cheeks and bushy tail), tiny flapping white wings.
  Silhouettes must differ clearly (size, proportions, tail, accessory), not just colours.
- Proportions are chibi: huge head (nearly body-sized), big ears with pink insides, large glossy eyes with highlights, small pink nose, "w" mouth,
  blush, whiskers, stubby limbs with pink toe beans on the pads. It must be adorable from the FRONT (menu) and clearly a cat from BEHIND and slightly above
  (gameplay: ears, back markings, tail, paws, accessory).
- `fly` mode is a superhero pose: body horizontal, front paws stretched forward, back legs trailing, tail streaming. `pose` mode is sitting/hovering upright,
  facing -Z, tail swishing, for the menu.
- Animation: breathing bob, tail wave as a chain following steerX, ears fold back with speed01, paws paddle gently, blink every few seconds, head turns into the
  steer, limbs flail and eyes become ">_<" or wide while tumble > 0, happy squint and wiggle while happy > 0. After ~7 s of straight flight it glances
  back over its shoulder at the camera for ~1.2 s. The caller applies yaw/pitch/bank/tumble spin to a parent; do not do it here.
- MeshToonMaterial with a 3-step gradient DataTexture + inverted-hull outlines (BackSide, slightly expanded along normals, constant-ish width).
  Smooth rounded shapes (spheres, capsules, lathes, deformed spheres); no visible gaps between parts. Markings via vertex colours or CanvasTexture,
  not floating discs. Merge static parts: at most ~45 draw calls per cat including outlines, at most 25k triangles.
- Does not add lights.

### `src/world/` (owner: WORLD), entry `src/world/index.js`
```js
export function createWorld(scene, { quality, seed }) -> {
  update(dt, camera, focusPos),    // stream chunks around focusPos, follow the camera with sky/water, advance time of day
  prewarm(pos),                    // synchronously build the near chunks
  heightAt(x, z),                  // terrain height (can be negative under water)
  surfaceAt(x, z),                 // max(heightAt, 0)
  normalAt(x, z, target),          // surface normal; straight up over water
  biomeAt(x, z),                   // { id, name } of the dominant biome
  hitProp(pos, radius),            // null | { normal: Vector3, kind } collision with trees/rocks/cacti etc. (simple cylinders/spheres), near chunks only
  setQuality(q),
  time,                            // 0..1 day fraction, readable and writable; starts at sunrise
  phase,                           // 'Sunrise'|'Day'|'Sunset'|'Night'
  sunDir                           // THREE.Vector3
}
```
- Biomes, about 2-3 km across, blended smoothly, noise driven, all reachable, neighbours varied: `meadow` "Mustard Meadows" (rolling green, flower patches,
  yellow mustard fields, round trees), `lakes` "Lotus Lakes" (water with islands, palms, big lotus pads and pink lotus flowers), `autumn` "Maple Woods"
  (dense red/orange/gold trees, hills), `desert` "Golden Canyon" (dunes, terraced mesas, stone arches or spires, cacti), `snow` "Snowy Peaks"
  (mountains to ~220 m, snow, pines, ice-blue shadows). The origin starts in meadow with open space for the first 400 m towards -Z.
  Mountains always leave flyable valleys; avoid cliffs steeper than ~60 degrees except mesas.
- Chunks: view distance about 900/1300/1800 m for low/med/high; LODs with skirts so there are no cracks; border-correct normals so there are no seams;
  build with a time budget of about 3 ms/frame, nearest and in front first; pool or dispose of the old. No visible holes at 170 m/s.
- Colour via vertex colours by biome, height, slope and noise, smooth-shaded, plus subtle large mottling so low flying reads as fast. Toon/Lambert lighting.
- Props: InstancedMesh per chunk with shared low-poly rounded geometry (about 3-6 kinds per biome), random scale, yaw and tint; thinned by quality; near radius only and
  scaled or faded in so popping is not noticeable. Occasional landmarks: windmill, hot-air balloon, stepped temple-like ruin, giant yarn ball.
- Water: one large plane following the focus, cheap shader: sky-tinted fresnel, soft moving ripples, sparkling sun glitter towards the sun, distance fade into fog.
  Shoreline foam only if cheap.
- Sky dome shader: gradient by time of day, soft sun with glow, moon, twinkling stars at night. Fog colour always matches the horizon. Horizon seam must be invisible.
- Clouds: soft puffy 3D toon clouds (instanced squashed spheres), some low enough to fly through (150-300 m), wrapping around the focus, tinted by time of day.
- Owns ALL lights (hemisphere + directional). A full day lasts 8 minutes: sunrise pink/peach, bright day, orange sunset, starry blue night that is still
  bright enough to play (never murky).

### `src/ui.js`, `src/style.css`, `src/audio.js` (owner: UI)
```js
export function createUI(root, { cats, onStart(catId), onSelect(catId), onPause(), onResume(), onLand(), onHome(), onMute(bool), getMuted() }) -> {
  show(screen),            // 'menu' | 'play' | 'pause' | 'summary'
  setBest(n),
  hud({ score, speedKmh, altitude, fish, combo, comboT /*0..1 left*/, distanceKm, boost01 }),  // called every frame; write to the DOM only when a value changes
  popup(text, sub),        // floating praise, e.g. "+300", "Ring x3"; stacks nicely and self-removes
  banner(title, sub),      // large soft text for biome and time of day
  hint(textOrNull),
  stick(x0, y0, x, y) / stickHide(),   // faint touch-stick visual, px
  summary({ score, best, isBest, fish, rings, distanceKm, seconds, maxCombo, topKmh })
}
export function createAudio() -> {
  unlock(),                // call in a user gesture
  setMuted(b), muted,      // persisted by audio in localStorage 'billiudd.muted' (try/catch)
  setFlight(speed01, skim01, playing),   // wind level and pitch, every frame
  ring(combo), fish(), boost(), bump(), splash(), meow(kind /*'happy'|'ouch'|'hello'*/, pitchMul), click(),
  setMusic(on, night01), suspend(), resume()
}
```
- The menu overlays a live 3D scene in which the chosen cat is in the CENTRE of the screen: keep the middle 45% of the height clear in portrait. Logo "Billi Udd" at the top with a
  small "बिल्ली उड़" under it; at the bottom the cat name and blurb with left/right arrows and dots, a large FLY button, the best score, one line on controls.
  Swiping or arrow keys also change the cat; Enter starts.
- HUD is minimal and must NOT resemble a dial-gauge flight HUD: top-left score with fish count; top-centre combo pill with a draining bar (only when combo > 1);
  top-right round pause and mute buttons (44 px or larger); bottom-left a small rounded speed bar shaped like a cat's tail or paw, with km/h, and altitude.
  Everything legible over bright sky and snow. HUD never blocks steering: pointer-events none except on buttons.
- Pause: Resume, "Land and see score", Home, mute. Summary: score, best with a celebration, stats, "Fly again", "Change cat".
- Font: Baloo 2 from `@fontsource/baloo-2/files/*.woff2` (latin 500, 700, 800; devanagari 700) via @font-face in the CSS (esbuild inlines it).
  Respect safe-area insets, prefers-reduced-motion, landscape phones (height 360 px) and desktop. Buttons are real `<button>`s with aria-labels and focus styles.
  `touch-action: none`, no text selection, no scrolling, no pull-to-refresh, no long-press menu.
- Audio is all Web Audio synthesis. Meows must sound like a cat: pitch glide up then down, sawtooth/pulse through moving formant bandpasses, short. Music: gentle generative
  pentatonic (kalimba/soft pluck + warm pad, light rhythm), ~88 bpm with a look-ahead scheduler, sparser and dreamier at night. Master limiter; quiet by default. Never throws if
  AudioContext is missing. Cap simultaneous voices, disconnect finished nodes.

### `src/main.js`, `src/flight.js`, `src/pickups.js`, `src/effects.js`, `src/input.js` (owner: GAME)
- `input.js`: `createInput(canvas) -> { x, y, update(dt), onStick, enabled }`, smoothed. Touch: press anywhere, displacement from the press point / (24% of min screen side), through the radial curve in `stick.js` (14% dead zone, gentle until a full push);
  release returns to neutral. Drag up = climb. Mouse: cursor offset from the screen centre with a dead zone, neutral when it leaves the window. Keyboard: arrows/WASD, takes over until the mouse next moves.
  Clears on blur.
- `flight.js`: pure logic, no DOM. Speed 38..170 m/s, cruise 70. Steering: yaw rate up to ~1.15 rad/s, pitch target up to about +/-0.85 rad, returns to level when released, everything smoothed.
  Bank up to ~0.9 rad into turns. Diving gains speed, climbing spends it, drag settles to cruise. Skimming under ~14 m above the surface gives a steady boost that grows with closeness, and
  score ticks. Soft ceiling at 340 m. Gentle automatic lift when about to hit terrain slowly and without input, so beginners rarely crash.
- Bounce: on ground, water or prop hit, reflect off the normal with an upward bias, speed x0.55 (never under 38), tumble 1 -> 0 over 0.9 s with a playful spin that ends exactly upright, combo reset, 1.2 s
  prop immunity. The cat can never be under the surface or stuck; repeated hits in a valley always escape upward. Never ends the run.
- `pickups.js`: glowing torus rings (radius ~9 m, forgiving hit test using the segment travelled this frame) in gently curving courses of 5-8 placed ahead of the cat, 160-260 m apart, 15-70 m above the surface
  and never intersecting terrain; every so often a golden ring (double, big boost). Fish (cute, chunky, golden, spinning) in arcs between the rings and low over water, with a small magnet effect. If the cat leaves the
  course, a new one appears ahead. Pool everything; use instancing where useful. A soft edge arrow is not needed.
- Scoring: ring 100 x combo, golden 250 x combo, fish 25 x combo, skimming ticks, 1 point per 10 m. Combo +1 per ring to x8, 9 s to the next ring.
- `effects.js`: speed lines (72 instanced streaks at the screen edges, longer, thicker and brighter with speed, stronger when low and boosting), soft trail ribbon from the tail, sparkle bursts on pickups, dust/leaves/snow puffs near the ground by biome, splash and wake when skimming water, blob shadow
  on the surface under the cat.
- Camera: spring chase, about 9 m behind and 3 m above, scaled 0.78 (slow) to 1.45 (top speed) so the cat pulls away as it speeds up, lags in turns, slight roll with bank, FOV 62 -> 82 with speed (use a wider vertical FOV in portrait so the sides remain visible), never under the terrain, small shake on bumps.
  The cat sits around 60-65% down the screen, about 15-20% of the screen width in portrait.
- `main.js`: states menu/play/pause/summary. In the menu the chosen cat hovers in `pose` mode facing the camera above the meadow with a slow orbit sway. Smooth camera transition into flight. Hints for the first seconds of the
  first flight. Biome and time-of-day banners, no more often than every 12 s. Auto-pause when the tab is hidden. Resize and orientation handling. dt clamped to 1/20.
- Quality: initial tier from coarse pointer/deviceMemory/cores; pixel ratio cap 1.25/1.5/2; adapts to the average frame time with hysteresis (first pixel ratio, then tier). URL params: `?q=low|med|high` pins it, `?debug` shows fps and draw calls.
- Best score in localStorage `billiudd.best`, last cat in `billiudd.cat`, all in try/catch. If WebGL is unavailable show a friendly message.
- `window.__billi = { state, flight, world, renderer, step(seconds) }` for tests; `step` advances the simulation at fixed dt without rendering every frame.
