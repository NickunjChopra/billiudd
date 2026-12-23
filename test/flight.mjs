import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createFlight, F } from '../src/flight.js';

export function terrain(h) {
  return {
    heightAt: h,
    surfaceAt: (x, z) => Math.max(h(x, z), 0),
    normalAt(x, z, out) {
      if (h(x, z) < 0) return out.set(0, 1, 0);
      const e = 0.5;
      return out.set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize();
    },
    hitProp: () => null,
  };
}
const flat = terrain(() => -5);
const rough = terrain((x, z) => 60 * Math.sin(x / 45) * Math.sin(z / 38) + 35 * Math.sin((x + z) / 23) + 20
  + (Math.sin(x / 210) * Math.sin(z / 170) > 0.6 ? 90 : 0)); // includes sheer mesas
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const run = (f, secs, x, y, fps = 60) => { for (let i = 0; i < Math.round(secs * fps); i++) f.update(1 / fps, { x, y }); };
const make = (t = flat, y = 200) => { const f = createFlight(t); f.reset(0, y, 0, 0); return f; };

test('settles to cruise', () => {
  const f = make();
  f.state.speed = 160; run(f, 30, 0, 0);
  assert.ok(Math.abs(f.state.speed - F.CRUISE) < 1);
  f.state.speed = 40; run(f, 20, 0, 0);
  assert.ok(Math.abs(f.state.speed - F.CRUISE) < 1);
});

test('dives gain speed, climbs lose it, release levels off', () => {
  const d = make(flat, 300); run(d, 1.5, 0, -1);
  assert.ok(d.state.speed > 95, `dive ${d.state.speed}`);
  const c = make(); run(c, 1.5, 0, 1);
  assert.ok(c.state.speed < 55, `climb ${c.state.speed}`);
  run(c, 4, 0, 0);
  assert.ok(Math.abs(c.state.pitch) < 0.01 && Math.abs(c.state.bank) < 0.01);
});

test('right input turns right and banks right', () => {
  const f = make(); run(f, 1, 1, 0);
  assert.ok(f.state.pos.x > 5 && f.state.bank < -0.5);
});

test('30 and 120 fps agree', () => {
  const a = make(), b = make();
  for (const f of [a, b]) {
    const fps = f === a ? 30 : 120;
    run(f, 2, 0.7, -0.6, fps); run(f, 2, -0.3, 0.8, fps); run(f, 2, 0, 0, fps);
  }
  assert.ok(a.state.pos.distanceTo(b.state.pos) < 3, `${a.state.pos.distanceTo(b.state.pos)}`);
  assert.ok(Math.abs(a.state.speed - b.state.speed) < 1);
});

test('tumble ends at exactly 0, upright', () => {
  const f = make(flat, 120);
  let hit = false;
  for (let i = 0; i < 600 && !hit; i++) { f.update(1 / 60, { x: 0, y: -1 }); hit = f.state.tumble > 0; if (!hit) f.state.speed = 140; }
  assert.ok(hit, 'a fast dive bounces');
  assert.ok(f.state.speed >= F.MIN);
  run(f, 1, 0, 0);
  assert.equal(f.state.tumble, 0);
  assert.equal(f.state.spin, 0);
});

test('10 minutes of random steering over steep terrain', () => {
  for (const seed of [3, 11, 99]) {
    const r = rng(seed), f = make(rough, 90), s = f.state;
    const input = { x: 0, y: 0 }, past = [];
    let bumps = 0;
    for (let i = 0; i < 600 * 60; i++) {
      if (i % 40 === 0) { input.x = r() * 2 - 1; input.y = r() * 2.4 - 1.6; }
      f.update(1 / 60, input);
      bumps += s.events.filter((e) => e === 'bump').length; s.events.length = 0;
      assert.ok(s.pos.y >= rough.surfaceAt(s.pos.x, s.pos.z) - 1e-6, `under surface at frame ${i}`);
      assert.ok(s.speed >= F.MIN - 1e-9 && s.speed <= F.MAX + 1e-9);
      assert.ok(s.pos.y < 420);
      past.push(new Vector3().copy(s.pos));
      // not stuck: some point of the last 3 s is far from where that window began (a bounce may double back)
      if (past.length > 180) {
        const start = past.shift();
        assert.ok(past.some((p) => p.distanceTo(start) > 25), `stuck at frame ${i} seed ${seed}`);
      }
    }
    assert.ok(bumps > 10, `terrain was actually exercised (${bumps})`);
  }
});
