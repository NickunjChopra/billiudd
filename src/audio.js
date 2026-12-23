// All sound is Web Audio synthesis. Nothing is created until unlock(); every method is safe to call at any time.
const KEY = 'billiudd.muted';
const MAX_SFX = 20, MAX_MUSIC = 24;
const STEP = 60 / 88 / 2; // eighth note
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // major pentatonic, semitones from C
const CHORDS = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]]; // C Am F G
const hz = (semi, base = 261.63) => base * 2 ** (semi / 12);
const clamp01 = (v) => Math.max(0, Math.min(1, v || 0));

export function createAudio() {
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
  let ctx = null, master, sfx, music, echo, noise, wind, windBand, skim;
  let held = false; // suspend() was called
  let musicOn = false, night = 0, timer = 0, nextT = 0, step = 0, note = 4;
  let windV = 0, skimV = 0, pitchV = 0;
  const live = { sfx: 0, music: 0 };

  function init() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // limiter, then a soft clipper as a hard ceiling (output can never exceed 0.75)
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12; limit.knee.value = 8; limit.ratio.value = 12;
    limit.attack.value = 0.003; limit.release.value = 0.2;
    const clip = ctx.createWaveShaper();
    clip.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.85 * Math.tanh((i / 512 - 1) / 0.85));
    master = gain(muted ? 0 : 0.6);
    master.connect(limit); limit.connect(clip); clip.connect(ctx.destination);
    sfx = gain(1.3); sfx.connect(master);
    music = gain(0); music.connect(master);
    const delay = ctx.createDelay(2), feedback = gain(0.35), tone = filter('lowpass', 1800);
    echo = gain(0.15); delay.delayTime.value = STEP * 3;
    echo.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay); tone.connect(music);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = loopNoise();
    windBand = filter('bandpass', 400, 0.6); wind = gain(0);
    src.connect(windBand); windBand.connect(wind); wind.connect(master);
    const hiss = filter('highpass', 2500); skim = gain(0);
    src.connect(hiss); hiss.connect(skim); skim.connect(master);
    src.start();
  }

  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function filter(type, f, q = 0.7) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  function loopNoise() { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; return s; }

  // One voice: build(k) makes nodes, wrapping each in k.n() and sources in k.osc()/k.noise(); all are released when it ends.
  function voice(kind, t, dur, build) {
    if (live[kind] >= (kind === 'sfx' ? MAX_SFX : MAX_MUSIC)) return;
    const nodes = [], sources = [];
    const n = (node) => (nodes.push(node), node);
    const run = (s) => { n(s); s.start(t); s.stop(t + dur + 0.02); sources.push(s); return s; };
    build({
      n,
      osc(type, f) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); return run(o); },
      noise() { return run(loopNoise()); },
      filter: (type, f, q) => n(filter(type, f, q)),
      // percussive envelope into `out`
      env(out, peak, attack = 0.005, end = dur) {
        const g = n(gain(0));
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(peak * 0.001, t + end);
        g.gain.setValueAtTime(0, t + end);
        g.connect(out);
        return g;
      },
    });
    live[kind]++;
    sources[0].onended = () => { live[kind]--; for (const x of nodes) x.disconnect(); };
  }

  const ready = () => ctx && !muted && !held;
  function play(dur, build, delay = 0) {
    if (!ready()) return;
    const t = ctx.currentTime + 0.01 + delay;
    voice('sfx', t, dur, (k) => build(k, t));
  }
  function tone(type, f0, f1, dur, peak, delay) {
    play(dur, (k, t) => {
      const o = k.osc(type, f0);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      o.connect(k.env(sfx, peak));
    }, delay);
  }
  function hit(type, f0, f1, dur, peak, attack, q) {
    play(dur, (k, t) => {
      const f = k.filter(type, f0, q);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      k.noise().connect(f);
      f.connect(k.env(sfx, peak, attack));
    });
  }

  function pluck(t, f, peak, dur) {
    voice('music', t, dur, (k) => {
      const out = k.env(music, peak, 0.006);
      out.connect(echo);
      k.osc('sine', f).connect(out);
      const g = k.env(out, 0.25, 0.003, 0.12);
      k.osc('sine', f * 3).connect(g);
    });
  }

  function schedule(t) {
    const beat = step % 8, chord = CHORDS[Math.floor(step / 8) % 4];
    const day = 1 - night;
    if (beat === 0) {
      const dur = STEP * 8 + 0.6;
      voice('music', t, dur, (k) => {
        const lp = k.filter('lowpass', 700 + 500 * day);
        const g = k.n(gain(0));
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.035, t + 0.8);
        g.gain.setValueAtTime(0.035, t + dur - 0.9);
        g.gain.linearRampToValueAtTime(0, t + dur);
        lp.connect(g); g.connect(music);
        for (const s of chord) for (const detune of [-6, 6]) { const o = k.osc('triangle', hz(s)); o.detune.value = detune; o.connect(lp); }
      });
      pluck(t, hz(chord[0] - 12), 0.14, 1.2);
    }
    if (Math.random() < (beat % 2 ? 0.3 : 0.75) * (1 - 0.55 * night)) {
      note = Math.max(0, Math.min(SCALE.length - 1, note + Math.floor(Math.random() * 5) - 2));
      pluck(t, hz(SCALE[note], night > 0.5 ? 261.63 : 523.25), 0.11, 0.7 + night);
    }
    if (day > 0.4) {
      if (beat % 4 === 0) voice('music', t, 0.18, (k) => { const o = k.osc('sine', 120); o.frequency.exponentialRampToValueAtTime(55, t + 0.15); o.connect(k.env(music, 0.11 * day)); });
      if (beat % 2) voice('music', t, 0.06, (k) => { const f = k.filter('highpass', 6000); k.noise().connect(f); f.connect(k.env(music, 0.035 * day)); });
    }
    step++;
  }
  function tick() {
    if (!ready()) return;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05; // after a stall, never burst
    while (nextT < ctx.currentTime + 0.2) { schedule(nextT); nextT += STEP; }
  }

  const to = (param, v, tc) => param.setTargetAtTime(v, ctx.currentTime, tc);
  const safe = (p) => { p?.catch?.(() => {}); };

  return {
    get muted() { return muted; },
    unlock() {
      try {
        if (!ctx) init();
        if (ctx && !held && ctx.state !== 'running') safe(ctx.resume());
        if (ctx && musicOn && !timer) { to(music.gain, 1, 0.5); timer = setInterval(tick, 25); }
      } catch { ctx = null; }
    },
    setMuted(b) {
      muted = !!b;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* private mode */ }
      if (ctx) to(master.gain, muted ? 0 : 0.6, 0.03);
    },
    setFlight(speed01, skim01, playing) {
      if (!ctx) return;
      const s = clamp01(speed01), k = playing ? clamp01(skim01) : 0;
      const w = playing ? 0.025 + 0.16 * s * s + 0.04 * k : 0;
      // only schedule on audible changes, so the automation timeline stays small
      if (Math.abs(w - windV) > 0.004 || (!w && windV)) to(wind.gain, (windV = w), 0.15);
      if (Math.abs(k * 0.07 - skimV) > 0.004 || (!k && skimV)) to(skim.gain, (skimV = k * 0.07), 0.1);
      if (Math.abs(s - pitchV) > 0.02) { pitchV = s; to(windBand.frequency, 300 + 900 * s, 0.2); }
    },
    ring(combo = 1) {
      const f = hz(SCALE[Math.max(0, Math.min(7, combo - 1))], 523.25);
      [f, f * 1.5, f * 2].forEach((x, i) => tone('sine', x, x, 0.6 - i * 0.1, 0.22 - i * 0.05, i * 0.07));
      tone('triangle', f * 4, f * 4, 0.25, 0.05, 0.14);
    },
    fish() { tone('triangle', 1175, 1320, 0.09, 0.18); tone('triangle', 1760, 1980, 0.14, 0.15, 0.07); },
    boost() { hit('bandpass', 350, 3200, 0.7, 0.4, 0.2, 1.2); tone('sine', 260, 780, 0.5, 0.12); },
    bump() { tone('sine', 170, 55, 0.25, 0.5); hit('lowpass', 900, 200, 0.18, 0.3); },
    splash() { hit('bandpass', 2600, 500, 0.55, 0.45, 0.02, 0.8); hit('highpass', 3000, 6000, 0.3, 0.12, 0.05); },
    click() { tone('triangle', 900, 560, 0.06, 0.2); },
    meow(kind = 'happy', pitchMul = 1) {
      // [start, peak, end Hz, seconds, position of the peak]
      const [a, b, c, dur, at] = { happy: [560, 860, 640, 0.36, 0.45], ouch: [820, 960, 380, 0.3, 0.18], hello: [470, 740, 440, 0.55, 0.35] }[kind] ?? [520, 760, 480, 0.45, 0.4];
      const p = pitchMul || 1;
      play(dur, (k, t) => {
        const peak = t + dur * at, end = t + dur;
        const o = k.osc('sawtooth', a * p);
        o.frequency.exponentialRampToValueAtTime(b * p, peak);
        o.frequency.exponentialRampToValueAtTime(c * p, end);
        const vib = k.osc('sine', 7), depth = k.n(gain(12 * p));
        vib.connect(depth); depth.connect(o.frequency);
        const out = k.n(gain(0));
        out.gain.setValueAtTime(0, t);
        out.gain.linearRampToValueAtTime(0.55, t + 0.05);
        out.gain.setValueAtTime(0.55, t + dur * 0.6);
        out.gain.linearRampToValueAtTime(0, end);
        out.connect(sfx);
        // two moving formants: closed "m", open "e-a", rounded "ow"
        for (const [f0, f1, f2, q, level] of [[450, 1150, 650, 4, 1], [2300, 1900, 1000, 6, 0.7]]) {
          const f = k.filter('bandpass', f0 * p, q), g = k.n(gain(level));
          f.frequency.exponentialRampToValueAtTime(f1 * p, peak);
          f.frequency.exponentialRampToValueAtTime(f2 * p, end);
          o.connect(f); f.connect(g); g.connect(out);
        }
      });
    },
    setMusic(on, night01) {
      night = clamp01(night01);
      if (ctx && Math.abs(echo.gain.value - (0.12 + 0.3 * night)) > 0.02) echo.gain.value = 0.12 + 0.3 * night;
      if (!!on === musicOn) return;
      musicOn = !!on;
      if (!ctx) return;
      to(music.gain, musicOn ? 1 : 0, 0.4);
      clearInterval(timer);
      timer = musicOn ? setInterval(tick, 25) : 0;
    },
    suspend() { held = true; if (ctx) safe(ctx.suspend()); },
    resume() { held = false; if (ctx) safe(ctx.resume()); },
  };
}
