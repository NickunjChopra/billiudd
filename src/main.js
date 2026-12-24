// Billi Udd: game states and the glue between the modules.
import * as THREE from 'three';
import { CATS, createCat } from './cats.js';
import { createWorld } from './world/index.js';
import { createUI } from './ui.js';
import { createAudio } from './audio.js';
import { createFlight, F } from './flight.js';
import { createPickups, createScore, RING } from './pickups.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createCameraRig } from './camera.js';
import { createWarp } from './warp.js';
import { createQuality } from './quality.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

function boot() {
  const canvas = document.getElementById('game');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    document.body.innerHTML = '<p style="font:600 20px/1.5 system-ui;color:#4a2f2a;padding:32px;text-align:center">Oh no, the cats could not take off.<br>This browser has no WebGL. Please try the latest Chrome.</p>';
    document.body.style.background = '#f7d9c4';
    return;
  }

  const params = new URLSearchParams(location.search);
  const scene = new THREE.Scene();
  const quality = createQuality(params.get('q'), (tier, ratio) => {
    renderer.setPixelRatio(ratio);
    world.setQuality(tier);
  });
  renderer.setPixelRatio(quality.ratio());
  const seed = Number(params.get('seed')) || 1 + Math.floor(Math.random() * 1e6);
  const world = createWorld(scene, { quality: quality.tier, seed });
  const flight = createFlight(world);
  const pickups = createPickups(scene, { world });
  const effects = createEffects(scene);
  const rig = createCameraRig(world);
  const warp = createWarp(renderer);
  const camera = rig.camera;
  const input = createInput(canvas);
  const audio = createAudio();
  const score = createScore();

  // yaw/pitch/bank on the outer group, the tumble spin on the inner one
  const catRig = new THREE.Group();
  catRig.rotation.order = 'YXZ';
  const catSpin = new THREE.Group();
  catRig.add(catSpin);
  scene.add(catRig);

  let catId = store.get('billiudd.cat');
  if (!CATS.some((c) => c.id === catId)) catId = CATS[0].id;
  let cat = null;
  function setCat(id) {
    if (cat) { catSpin.remove(cat.group); cat.dispose(); }
    catId = id;
    cat = createCat(id);
    catSpin.add(cat.group);
    store.set('billiudd.cat', id);
  }
  setCat(catId);

  let best = Number(store.get('billiudd.best')) || 0;
  let state = 'menu', t = 0, flightT = 0, happy = 0, topSpeed = 0, flights = 0, hintStep = -1;
  let biomeId = '', phase = '', bannerWait = 0, musicWait = 0, grazeWait = 0, meowWait = 0;
  // Barrel roll after every golden ring: one full turn on the spot around the cat's own axis. Looks only; steering is unaffected.
  const ROLL = 0.95, AXIS = 0.12;
  let rollT = 0, rollDir = 1;
  const catState = { t: 0, steerX: 0, pitch: 0, speed01: 0, tumble: 0, happy: 0, mode: 'pose' };
  const hud = { score: 0, speedKmh: 0, altitude: 0, fish: 0, combo: 0, comboT: 0, distanceKm: 0, boost01: 0 };

  const ui = createUI(document.getElementById('ui'), {
    cats: CATS,
    initialCat: catId,
    onStart: start,
    onSelect(id) {
      audio.unlock(); music(true);
      setCat(id);
      audio.meow('hello', pitchOf(id));
    },
    onPause: pause,
    onResume: resume,
    onLand: land,
    onHome: home,
    onMute(b) { audio.unlock(); audio.setMuted(b); },
    getMuted: () => audio.muted,
    onSteer: () => { audio.unlock(); audio.click(); setTilt(!input.tilt.on); },
    onFullscreen() { audio.click(); fullscreen(!document.fullscreenElement); },
  });
  // Phones go full screen on take-off, unless the player left it on purpose. iPhones do not support it.
  let wantFull = matchMedia('(pointer: coarse)').matches;
  function fullscreen(on) {
    if (!document.fullscreenEnabled || on === !!document.fullscreenElement) return;
    const p = on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen();
    p?.catch?.(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    if (!document.hidden) wantFull = on;
    ui.setFullscreen(on);
  });
  let steerNote = 0;
  async function setTilt(on) {
    clearTimeout(steerNote);
    if (!on) input.tilt.stop();
    else {
      ui.setSteer(false, 'Checking sensors...');
      if (!(await input.tilt.start())) {
        ui.setSteer(false, isSecureContext ? 'No motion sensor found' : 'Tilt needs an https link');
        steerNote = setTimeout(() => ui.setSteer(false), 3000);
        return;
      }
    }
    ui.setSteer(on);
  }
  ui.setSteer(false);

  // Tilting never touches the screen, so keep the phone from dimming mid-flight.
  let lock = null;
  async function keepAwake(on) {
    try {
      if (!on) { const l = lock; lock = null; await l?.release(); }
      else if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen');
      if (lock && state !== 'play') { const l = lock; lock = null; await l.release(); }
    } catch { /* unsupported or refused */ }
  }
  ui.setBest(best);
  input.onStick = (x0, y0, x, y) => (x0 === undefined ? ui.stickHide() : ui.stick(x0, y0, x, y));

  const pitchOf = (id) => ({ laddu: 0.85, jamun: 1, barfi: 1.2, chomu: 0.7, lokhand: 0.78 })[id] ?? 1;
  const night = () => clamp((0.12 - world.sunDir.y) / 0.3, 0, 1);
  function music(on) { audio.setMusic(on, night()); }

  function toHome() {
    flight.reset(0, world.surfaceAt(0, 0) + 24, 0, 0);
    world.prewarm(flight.state.pos);
    pickups.reset();
    effects.reset(flight.state.pos);
  }

  function start(id) {
    audio.unlock();
    if (wantFull) fullscreen(true); // must run inside the tap
    if (id && id !== catId) setCat(id);
    // From the menu the cat takes off where it hovers; "Fly again" continues from where it landed.
    const s = flight.state;
    if (state === 'menu') toHome();
    else flight.reset(s.pos.x, s.pos.y, s.pos.z, s.yaw);
    pickups.reset();
    effects.reset(s.pos);
    score.reset();
    flightT = 0; topSpeed = s.speed; happy = 0; bannerWait = 4;
    biomeId = world.biomeAt(s.pos.x, s.pos.z).id;
    phase = world.phase;
    hintStep = flights++ === 0 ? 0 : -1;
    state = 'play';
    keepAwake(true);
    rig.beginChase(s);
    input.enabled = true;
    ui.show('play');
    audio.meow('happy', pitchOf(catId));
    music(true);
  }

  // A tab closed mid-flight still keeps its best score.
  function keepBest() {
    if (score.score > best) store.set('billiudd.best', String(score.score));
  }

  function pause() {
    if (state !== 'play') return;
    state = 'pause';
    keepAwake(false);
    input.enabled = false;
    audio.setFlight(0, 0, false);
    ui.show('pause');
  }
  function resume() {
    if (state !== 'pause') return;
    audio.unlock(); audio.resume();
    state = 'play';
    keepAwake(true);
    input.enabled = true;
    last = performance.now();
    ui.show('play');
  }
  function land() {
    const isBest = score.score > best;
    if (isBest) { best = score.score; store.set('billiudd.best', String(best)); ui.setBest(best); }
    state = 'summary';
    input.enabled = false;
    ui.hint(null);
    pickups.reset();
    effects.reset(flight.state.pos);
    // Hover high enough for the camera to circle without meeting a hill.
    flight.state.pos.y = Math.max(flight.state.pos.y, world.surfaceAt(flight.state.pos.x, flight.state.pos.z) + 14);
    flight.state.tumble = flight.state.spin = 0;
    audio.resume();
    audio.setFlight(0, 0, false);
    ui.summary({ score: score.score, best, isBest, fish: score.fish, rings: score.rings, distanceKm: flight.state.distance / 1000, seconds: flightT, maxCombo: score.maxCombo, topKmh: Math.round(topSpeed * 3.6) });
    ui.show('summary');
  }
  function home() {
    if (state === 'play' || state === 'pause') {
      if (score.score > best) { best = score.score; store.set('billiudd.best', String(best)); ui.setBest(best); }
    }
    state = 'menu';
    input.enabled = false;
    ui.hint(null);
    audio.resume();
    audio.setFlight(0, 0, false);
    toHome();
    ui.show('menu');
  }

  const HINTS = matchMedia('(pointer: coarse)').matches
    ? ['Press and drag to steer', 'Drag down to dive and speed up', 'Fly through the rings']
    : ['Steer with the mouse or WASD', 'Dive to speed up, climb to soar', 'Fly through the rings'];

  const TILT_HINTS = ['Tilt left and right to steer', 'Tilt away to dive, back to climb', 'Fly through the rings'];

  function fly(dt) {
    const s = flight.state;
    input.update(dt);
    flight.update(dt, input);
    flightT += dt;
    topSpeed = Math.max(topSpeed, s.speed);
    grazeWait -= dt; meowWait -= dt;

    for (const e of s.events) {
      if (e === 'graze') {
        if (s.overWater && grazeWait <= 0) { audio.splash(); grazeWait = 0.6; }
        continue;
      }
      score.breakCombo();
      rig.bump(0.45);
      audio.bump();
      if (e === 'splash') audio.splash();
      audio.meow('ouch', pitchOf(catId));
      effects.burst(s.pos, s.fwd, s.speed, false, true);
      happy = 0;
    }
    s.events.length = 0;

    pickups.update(dt, s.prev, s.pos, s.yaw);
    for (const e of pickups.events) {
      if (e.type === 'ring') {
        const pts = score.ring(e.golden);
        flight.kick(e.golden ? 45 : 16);
        happy = 1;
        ui.popup(`+${pts}`, e.golden ? 'Golden ring!' : score.combo > 1 ? `Ring x${score.combo}` : 'Nice!');
        audio.ring(score.combo);
        if (e.golden) {
          audio.boost();
          if (rollT <= 0) { rollT = ROLL; rollDir = input.x < -0.1 ? 1 : input.x > 0.1 ? -1 : Math.random() < 0.5 ? 1 : -1; }
        }
        if (meowWait <= 0 && (e.golden || Math.random() < 0.3)) { audio.meow('happy', pitchOf(catId)); meowWait = 5; }
        effects.burst(s.pos, s.fwd, s.speed, e.golden, true);
      } else {
        score.eat();
        audio.fish();
        effects.burst(e.pos, s.fwd, s.speed, true, false);
      }
    }
    pickups.events.length = 0;
    score.tick(dt, s.skim01, s.speed * dt);

    if (hintStep >= 0) {
      const i = flightT > 13 ? -1 : flightT > 8.5 ? 2 : flightT > 4.5 ? 1 : flightT > 1.2 ? 0 : -2;
      if (i !== -2 && i + 1 !== hintStep) {
        ui.hint(i < 0 ? null : input.tilt.on ? TILT_HINTS[i] : HINTS[i]);
        hintStep = i < 0 ? -1 : i + 1;
      }
    }

    bannerWait -= dt;
    if (bannerWait <= 0) {
      const b = world.biomeAt(s.pos.x, s.pos.z);
      if (b.id !== biomeId) { biomeId = b.id; ui.banner(b.name, 'now flying over'); bannerWait = 12; }
      else if (world.phase !== phase) { phase = world.phase; ui.banner(phase, b.name); bannerWait = 12; }
    }

    hud.score = score.score;
    hud.speedKmh = Math.round(s.speed * 3.6);
    hud.altitude = Math.max(0, Math.round(s.clearance));
    hud.fish = score.fish;
    hud.combo = score.combo;
    hud.comboT = score.comboT / RING.COMBO_TIME;
    hud.distanceKm = Math.round(s.distance / 100) / 10;
    hud.boost01 = Math.max(s.boost, s.skim01);
    ui.hud(hud);
    audio.setFlight(clamp((s.speed - F.MIN) / (F.MAX - F.MIN), 0, 1), s.skim01, true);
  }

  function tick(dt) {
    if (state === 'pause') return;
    t += dt;
    const s = flight.state;
    const flying = state === 'play';
    if (flying) fly(dt);

    catRig.position.copy(s.pos);
    if (!flying) catRig.position.y += Math.sin(t * 1.7) * 0.22;
    catRig.rotation.set(flying ? s.pitch : 0, flying ? s.yaw : 0, flying ? s.bank : 0);
    catSpin.rotation.set(flying && s.tumble > 0 ? Math.sin(s.spin) * 0.5 : 0, 0, flying ? s.spin : 0);
    rollT = flying && s.tumble === 0 ? Math.max(0, rollT - dt) : 0;
    const rp = 1 - rollT / ROLL, rollA = rollT > 0 ? rollDir * Math.PI * 2 * rp * rp * (3 - 2 * rp) : 0;
    catSpin.rotation.z += rollA;
    // the nose-to-tail axis runs slightly above the model's origin; pivot there so the cat turns on the spot
    catSpin.position.set(Math.sin(rollA) * AXIS, (1 - Math.cos(rollA)) * AXIS, 0);
    happy = Math.max(0, happy - dt * 0.9);
    catState.t = t;
    catState.steerX = flying ? input.x : 0;
    catState.pitch = flying ? s.pitch : 0;
    catState.speed01 = flying ? clamp((s.speed - F.MIN) / (F.MAX - F.MIN), 0, 1) : 0;
    catState.tumble = flying ? s.tumble : 0;
    catState.happy = happy;
    catState.mode = flying ? 'fly' : 'pose';
    cat.update(dt, catState);

    if (flying) rig.chase(dt, s);
    else rig.orbit(dt, catRig.position);
    world.update(dt, camera, s.pos);
    // the lens starts bending a little above cruising speed
    const rush = clamp((s.speed - 72) / 55, 0, 1);
    warp.update(dt, flying ? Math.min(1, rush * (2 - rush) + s.boost * 0.2) : 0);
    effects.setVisible(flying);
    effects.update(dt, flight, camera, world, flying, renderer.domElement.height);

    if ((musicWait -= dt) <= 0) { musicWait = 2; music(true); }
  }

  let dirty = true;
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    rig.resize(innerWidth, innerHeight);
    dirty = true;
  }
  addEventListener('resize', resize);
  addEventListener('orientationchange', resize);
  resize();

  addEventListener('pointerdown', () => { audio.unlock(); if (state === 'menu') music(true); }, { once: true });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    if (state === 'play') pause(); else if (state === 'pause') resume();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (state === 'play' || state === 'pause') keepBest(); pause(); audio.suspend(); }
    else { audio.resume(); last = performance.now(); dirty = true; }
  });

  const debug = params.has('debug') ? document.body.appendChild(document.createElement('div')) : null;
  if (debug) debug.style.cssText = 'position:fixed;left:50%;bottom:2px;transform:translateX(-50%);font:12px monospace;color:#fff;background:#0008;padding:2px 6px;z-index:9;pointer-events:none;white-space:nowrap';
  let fpsT = 0, frames = 0;

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    if (state === 'play') quality.frame(raw); // before drawing: resizing clears the canvas
    tick(Math.min(raw, 1 / 20));
    if (state !== 'pause' || dirty) { renderer.render(scene, camera); warp.render(); dirty = false; }
    if (debug) {
      frames++; fpsT += raw;
      if (fpsT > 0.5) {
        debug.textContent = `${Math.round(frames / fpsT)} fps  ${renderer.info.render.calls} calls  ${(renderer.info.render.triangles / 1000) | 0}k tris  ${quality.tier}`;
        frames = 0; fpsT = 0;
      }
    }
  }

  toHome();
  ui.show('menu');
  requestAnimationFrame(frame);

  window.__billi = {
    get state() { return state; },
    flight, world, renderer, warp, input, roll(d = 1) { rollT = ROLL; rollDir = d; }, pickups, score, camera, start, pause, land, home,
    step(seconds) {
      for (let left = seconds; left > 1e-6; left -= 1 / 60) tick(Math.min(left, 1 / 60));
      renderer.render(scene, camera);
      warp.render();
      return state;
    },
  };
}

boot();
