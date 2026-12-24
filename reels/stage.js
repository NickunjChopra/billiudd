// Injected before the game's own code: virtual clock, seeded randomness, autopilot, offline audio and the text overlay.
// The game always simulates at 60 Hz, so frame rate, preview and scouting all play out identically for one seed.
(() => {
  const cfg = window.__cfg;
  const STEP = 1 / 60;

  // ---- randomness: gameplay has its own stream; audio, timers and the renderer draw from another ----
  const mulberry = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const game = mulberry(cfg.seed), other = mulberry(cfg.seed ^ 0x5f3759df);
  let rand = game;
  Math.random = () => rand();
  const side = (fn) => {
    const was = rand;
    rand = other;
    try { return fn(); } finally { rand = was; }
  };

  // ---- virtual clock ----
  let now = 0, ids = 1;
  const timers = new Map();
  let rafs = new Map();
  const epoch = 1.7e12;
  performance.now = () => now;
  Date.now = () => epoch + now;
  const addTimer = (fn, ms, every, args) => {
    const id = ids++;
    timers.set(id, { fn, args, due: now + Math.max(every ? 1 : 0, ms || 0), every: every ? Math.max(1, ms) : 0 });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, false, args);
  window.setInterval = (fn, ms, ...args) => addTimer(fn, ms, true, args);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = ids++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };

  function advance() {
    now += STEP * 1000;
    for (;;) {
      let next = null;
      for (const [id, t] of timers) if (t.due <= now && (!next || t.due < next[1].due)) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      if (t.every) t.due += t.every; else timers.delete(id);
      side(() => t.fn(...t.args));
    }
    const run = rafs;
    rafs = new Map();
    for (const fn of run.values()) fn(now);
  }

  // ---- audio: an offline context that the frame loop steps through ----
  const Offline = window.OfflineAudioContext;
  let ac = null;
  window.AudioContext = class extends Offline {
    constructor() { super(2, Math.round(cfg.duration * 48000), 48000); ac = this; }
    get state() { return 'running'; }
    suspend() { return Promise.resolve(); }
    resume() { return Promise.resolve(); }
  };
  let paused = null, rendering = null;
  const suspendAt = (t) => Offline.prototype.suspend.call(ac, t);

  try {
    localStorage.setItem('billiudd.cat', cfg.roster ? 'laddu' : cfg.cat);
  } catch { /* no storage */ }

  // ---- the director ----
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  const endAt = cfg.duration - cfg.endCard;
  const intro = cfg.roster ? 3.6 : 1.4;
  const stats = { score: 0, rings: 0, fish: 0, bumps: 0, topKmh: 0, biomes: [], ringTimes: [], goldenTimes: [] };
  let G, steps = 0, frameNo = 0, started = false, landedAt = null, gilded = false, shown = 0, draw = true;
  const stick = { x: 0, y: 0 };
  const seconds = () => Math.round(steps * STEP * 10) / 10;

  function autopilot() {
    const ring = G.pickups.next, s = G.flight.state;
    let x = 0, y = 0;
    if (ring) {
      const dx = ring.pos.x - s.pos.x, dz = ring.pos.z - s.pos.z, d = Math.hypot(dx, dz);
      const far = clamp((d - 75) / 70, 0, 1), t = steps * STEP;
      x = clamp(-wrap(Math.atan2(-dx, -dz) - s.yaw) * 2.6, -1, 1) + Math.sin(t * 2.2) * 0.28 * far;
      // far from a ring: swoop down towards the ground, then pull back up into it ("skim": metres aimed above it)
      const low = G.world.surfaceAt(s.pos.x + s.fwd.x * 60, s.pos.z + s.fwd.z * 60) + (cfg.skim ?? 9);
      const aimY = ring.pos.y + Math.min(0, low - ring.pos.y) * far;
      y = clamp(Math.atan2(aimY - s.pos.y, Math.max(20, d - far * (d - 70))) / 0.85, -1, 1);
    }
    const k = 1 - Math.exp(-STEP * 8);
    stick.x += (clamp(x, -1, 1) - stick.x) * k;
    stick.y += (y - stick.y) * k;
    G.input.force = stick;
  }

  // ---- biome reels: the cat is moved to a chosen spot, on the ground of one biome ----
  const spots = [];
  const legs = cfg.tour ?? (cfg.biome ? [cfg.biome] : []);
  const legTime = (endAt - intro) / Math.max(1, legs.length);
  let leg = 0, cutAt = -1;

  // highest ground around a point
  const topAt = (x, z) => {
    let top = 0;
    for (let dz = -60; dz <= 60; dz += 20) for (let dx = -60; dx <= 60; dx += 20) top = Math.max(top, G.world.surfaceAt(x + dx, z + dz));
    return top;
  };

  // A start point and heading (near -Z, the way the posing cat faces) deterministic in the seed, or null.
  function trySpot(id, x, z, yaw, len, maxRise) {
    const W = G.world, fx = -Math.sin(yaw), fz = -Math.cos(yaw), base = W.surfaceAt(x, z);
    // the face shot sees a long way behind the start, so that is the same biome too
    for (let d = -640; d <= len; d += 40) for (const k of d < -40 ? [-220, 0, 220] : [-50, 0, 50]) {
      if (W.biomeAt(x + fx * d - fz * k, z + fz * d + fx * k).id !== id) return null;
    }
    let rise = 0;
    for (let d = 20; d <= 600; d += 20) rise = Math.max(rise, W.surfaceAt(x + fx * d, z + fz * d) - base - Math.max(0, d - 150) * 0.08);
    if (rise > maxRise) return null;
    const y = topAt(x, z) + 24;
    // the opening face shot looks back towards +Z
    for (let d = 20; d <= 300; d += 20) if (W.surfaceAt(x, z + d) > y - 6 + d * 0.06) return null;
    return { x, y, z, yaw, rise };
  }

  function findSpot(id) {
    const T = G.world.debug.terrain;
    const rnd = mulberry(cfg.seed ^ [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7));
    const yaws = [0, 0.15, -0.15, 0.3, -0.3];
    const found = [];
    for (const [len, maxRise] of [[1400, 14], [900, 14], [650, 24], [420, 40]]) {
      for (let n = 0; n < 6000 && found.length < 30; n++) {
        const spot = trySpot(id, (rnd() - 0.5) * 24000, (rnd() - 0.5) * 24000, yaws[n % yaws.length], len, maxRise);
        if (spot) found.push(spot);
      }
      if (found.length) break;
    }
    if (!found.length) throw new Error(`no spot in biome "${id}" for seed ${cfg.seed}`);
    return best(found);

    // lakes: the most lotus along the way; meadow: the most mustard
    function best(list) {
      const pretty = (p) => {
        let score = 0;
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        const at = (d, k) => [p.x + fx * d - fz * k, p.z + fz * d + fx * k];
        for (let d = 20; d <= 450; d += 15) for (const k of [-30, 0, 30]) {
          const [x, z] = at(d, k);
          if (id === 'lakes') score += G.world.heightAt(x, z) < -0.8 ? (T.n(x, z, 140, 114) > 0.1 ? 3 : 1) : 0;
          else if (id === 'meadow') score += T.fieldAt(x, z) === 1 ? 1 : 0;
        }
        return score;
      };
      return list.map((p) => ({ p, k: pretty(p) })).sort((a, b) => b.k - a.k)[0].p;
    }
  }

  // Moves the cat between frames, off the virtual clock: the new ground is built before it is ever drawn.
  function moveTo(p) {
    const s = G.flight.state;
    s.pos.set(p.x, p.y, p.z);
    s.prev.copy(s.pos);
    Object.assign(s, { yaw: p.yaw, pitch: 0, bank: 0, yawRate: 0 });
    s.fwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    side(() => G.world.prewarm(s.pos));
  }

  function simulate() {
    const t = steps * STEP;
    if (cfg.tour && started && leg < spots.length - 1 && t >= intro + (leg + 1) * legTime) {
      moveTo(spots[++leg]);
      G.pickups.reset();
      cutAt = t;
    }
    if (cfg.roster && !started && shown < 3 && t >= (shown + 1) * 0.9) {
      shown++;
      document.querySelector('[data-act=next]').click();
    }
    if (!started && t >= intro) { started = true; G.start(cfg.cat); }
    if (started && landedAt === null && t >= endAt) {
      landedAt = t;
      const p = G.flight.state.pos;
      if (spots.length) p.y = Math.max(p.y, topAt(p.x, p.z) + 28);
      G.land();
    }
    const flying = G.state === 'play';
    if (flying) autopilot();
    const tumble = G.flight.state.tumble;
    steps++;
    advance();
    if (!flying) return;
    const s = G.flight.state;
    if (s.tumble > tumble) stats.bumps++;
    stats.topKmh = Math.max(stats.topKmh, Math.round(s.speed * 3.6));
    const biome = G.world.biomeAt(s.pos.x, s.pos.z).name;
    if (!stats.biomes.includes(biome)) stats.biomes.push(biome);
    Object.assign(stats, { score: G.score.score, rings: G.score.rings, fish: G.score.fish });
    // golden rings normally belong to the second course, far too late for a short reel
    if (!gilded && G.pickups.next) {
      gilded = true;
      for (const i of cfg.golden ?? []) if (i < G.pickups.count) G.pickups.rings[i].golden = true;
    }
  }

  // ---- overlay ----
  const gold = (text) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\*([^*]+)\*/g, '<em>$1</em>');
  const CSS = `
    :root { --st: 100px !important; --sb: 160px !important; }
    #ui .menu, #ui .summary, #ui .topright, #ui .hint, #ui .banner, #ui .combo, #ui .stick { display: none !important; }
    #ui .popups { top: 348px; }
    #reel { position: fixed; inset: 0; z-index: 5; pointer-events: none; overflow: hidden; text-align: center; color: #4a2f2a; font: 800 16px/1.2 'Baloo 2', system-ui, sans-serif; }
    #reel > * { position: absolute; }
    #reel [hidden] { display: none !important; }
    #reel em { font-style: normal; color: #ffb02e; }
    #reel .cap, #reel .name, #reel .cta, #reel .bio { -webkit-text-stroke: .2em #4a2f2a; paint-order: stroke fill; color: #fff6e6; filter: drop-shadow(0 3px 0 #4a2f2a); text-wrap: balance; }
    #reel .cap { top: 194px; left: 24px; right: 24px; font-size: 38px; line-height: 1.12; }
    #reel .name { top: 512px; left: 48px; right: 48px; font-size: 46px; color: #ffb02e; }
    #reel .top { top: 104px; left: 0; right: 0; }
    #reel .logo { display: flex; justify-content: center; align-items: flex-end; margin: 0; font-size: 76px; line-height: 1; font-weight: 800; padding-top: .2em; filter: drop-shadow(0 .065em 0 #4a2f2a); }
    #reel .logo span { position: relative; display: block; transform: translateY(calc(var(--a) * var(--a) * .011em)) rotate(calc(var(--a) * 3deg)); }
    #reel .logo b { position: relative; display: block; color: #ffb02e; -webkit-text-stroke: .15em #4a2f2a; paint-order: stroke fill; }
    #reel .logo span:nth-child(n+7) b { color: #ff6f61; }
    #reel .logo .gap { width: .24em; }
    #reel .logo svg { position: absolute; width: .84em; height: .42em; left: 50%; top: -.17em; transform: translateX(-50%) rotate(-3deg); }
    #reel .hindi { display: inline-block; margin-top: 12px; font: 700 23px/1.35 'Baloo 2'; background: #fff6e6; border: 3px solid #4a2f2a; border-radius: 999px; padding: 1px 18px 0; box-shadow: 0 3px 0 #4a2f2a; transform: rotate(-2deg); }
    #reel .end { left: 48px; right: 48px; bottom: 166px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    #reel .cta { font-size: 25px; }
    #reel .url { background: #ffb02e; border: 3px solid #4a2f2a; border-radius: 999px; box-shadow: 0 4px 0 #4a2f2a; padding: 4px 16px 3px; font-size: 18px; white-space: nowrap; }
    #reel .bio { font-size: 21px; }
    #reel .place { right: 34px; top: 548px; background: #fff6e6; border: 3px solid #4a2f2a; border-radius: 999px; box-shadow: 0 3px 0 #4a2f2a; padding: 3px 13px 1px; font-size: 17px; white-space: nowrap; }
    #reel .flash { inset: 0; background: #fff6e6; }`;

  let el;
  function buildOverlay() {
    document.head.appendChild(document.createElement('style')).textContent = CSS;
    const root = document.body.appendChild(document.createElement('div'));
    root.id = 'reel';
    root.innerHTML = `<div class="cap" hidden></div><div class="name" hidden></div>
      <div class="top" hidden>${document.querySelector('#ui .logo').outerHTML}<p class="hindi" lang="hi">बिल्ली उड़</p></div>
      <div class="end" hidden><div class="cta">${gold(cfg.cta)}</div><div class="url">${gold(cfg.url)}</div><div class="bio">${gold(cfg.bio)}</div></div>
      <div class="place" hidden></div>
      <div class="flash" hidden></div>`;
    el = Object.fromEntries([...root.children].map((c) => [c.className, c]));
  }

  const popIn = (k) => { const u = k - 1; return 1 + u * u * (2.7 * u + 1.7); };
  function overlay(t) {
    const i = cfg.captions.findIndex((c) => t >= c.at && t < c.at + c.for);
    el.cap.hidden = i < 0;
    if (i >= 0) {
      const c = cfg.captions[i], html = gold(c.text);
      if (el.cap.dataset.i !== String(i)) { el.cap.dataset.i = i; el.cap.innerHTML = html; }
      const k = c.at === 0 ? 1 : clamp((t - c.at) / 0.25, 0, 1);
      el.cap.style.opacity = Math.min(1, k * 2, (c.at + c.for - t) / 0.2);
      el.cap.style.transform = `scale(${0.7 + 0.3 * popIn(k)})`;
    }
    el.name.hidden = !(cfg.roster && !started);
    if (!el.name.hidden) {
      el.name.textContent = document.querySelector('#ui .card h2').textContent;
      el.name.style.transform = `scale(${0.75 + 0.25 * popIn(clamp((t - shown * 0.9) / 0.25, 0, 1))})`;
    }
    const end = landedAt !== null;
    el.top.hidden = el.end.hidden = !end;
    el.place.hidden = end || !cfg.tour;
    if (!el.place.hidden) el.place.textContent = G.world.biomeAt(spots[leg].x, spots[leg].z).name;
    const cut = cutAt < 0 ? 0 : 0.8 * clamp(1 - (t - cutAt) / 0.16, 0, 1);
    el.flash.hidden = !end && !cut;
    el.flash.style.opacity = cut;
    if (end) {
      const a = Math.max(0, t - landedAt);
      const k = clamp((a - 0.1) / 0.35, 0, 1);
      for (const e of [el.top, el.end]) { e.style.opacity = Math.min(1, k * 2); e.style.transform = `scale(${0.8 + 0.2 * popIn(k)})`; }
      el.flash.style.opacity = 0.85 * clamp(1 - a / 0.3, 0, 1);
    }
  }

  // CSS animations run on the virtual clock too
  const seen = new WeakMap();
  function syncAnimations() {
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) seen.set(a, now);
      a.pause();
      a.currentTime = now - seen.get(a);
    }
  }

  window.__stage = {
    async setup() {
      G = window.__billi;
      for (const o of [G.renderer, G.warp]) {
        const render = o.render.bind(o);
        o.render = (...args) => { if (draw) side(() => render(...args)); };
      }
      G.renderer.setPixelRatio(cfg.ratio);
      const ring = G.score.ring;
      G.score.ring = (golden) => {
        if (golden) stats.goldenTimes.push(seconds());
        return ring(golden);
      };
      G.world.time = cfg.time;
      buildOverlay();
      await Promise.all([800, 700].map((w) => document.fonts.load(`${w} 38px "Baloo 2"`, 'Aa बिल्ली')));
      await document.fonts.ready;
      // the first tap starts the sound
      side(() => document.getElementById('game').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
      if (!ac) throw new Error('audio did not start');
      if (legs.length) {
        side(() => spots.push(...legs.map(findSpot)));
        // landing from the menu leaves the cat hovering wherever it is put, and take-off continues from there
        side(() => G.land());
        moveTo(spots[0]);
      }
    },

    // One video frame: simulate, draw, and let the audio render up to the same moment.
    async frame(sound) {
      const i = frameNo++, per = 60 / cfg.fps;
      if (sound && i > 0) await paused;
      for (let k = 0; k < per; k++) { draw = k === per - 1; simulate(); }
      overlay(i / cfg.fps);
      syncAnimations();
      if (!sound) return;
      const next = (i + 1) / cfg.fps;
      paused = next < cfg.duration - 1e-6 ? suspendAt(next) : null;
      if (i === 0) rendering = ac.startRendering();
      else Offline.prototype.resume.call(ac);
    },

    async audio() {
      const buf = await rendering;
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      const pcm = new Int16Array(buf.length * 2);
      for (let i = 0; i < buf.length; i++) {
        pcm[i * 2] = clamp(l[i], -1, 1) * 32767;
        pcm[i * 2 + 1] = clamp(r[i], -1, 1) * 32767;
      }
      const bytes = new Uint8Array(pcm.buffer);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },

    // Play the whole reel without drawing anything.
    scout() {
      draw = false;
      while (steps * STEP < endAt + STEP) {
        const rings = G.score.rings;
        simulate();
        if (G.score.rings > rings) stats.ringTimes.push(seconds());
      }
      return stats;
    },

    stats: () => stats,
  };

})();
