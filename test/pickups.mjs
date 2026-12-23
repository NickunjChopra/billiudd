import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createPickups, createScore, RING } from '../src/pickups.js';
import { createFlight } from '../src/flight.js';

function terrain(h) {
  return {
    heightAt: h,
    surfaceAt: (x, z) => Math.max(h(x, z), 0),
    normalAt: (x, z, out) => out.set(h(x - 1, z) - h(x + 1, z), 2, h(x, z - 1) - h(x, z + 1)).normalize(),
    hitProp: () => null,
  };
}
const worlds = {
  water: terrain(() => -4),
  hills: terrain((x, z) => 22 * Math.sin(x / 130) * Math.cos(z / 170) + 8),
  mountains: terrain((x, z) => 90 * Math.sin(x / 260) * Math.sin(z / 300) + 40),
};
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

test('rings never intersect terrain', () => {
  const steep = terrain((x, z) => 60 * Math.sin(x / 45) * Math.sin(z / 38) + 35 * Math.sin((x + z) / 23) + 20);
  for (const world of [...Object.values(worlds), steep]) {
    const p = createPickups(new Scene(), { world, random: rng(5) });
    for (let c = 0; c < 40; c++) {
      p.spawnCourse(new Vector3(c * 731, 60, -c * 517), c);
      for (const r of p.rings.slice(0, p.count)) {
        for (let a = 0; a < 64; a++) {
          const u = Math.cos(a / 64 * Math.PI * 2) * RING.OUTER, v = Math.sin(a / 64 * Math.PI * 2) * RING.OUTER;
          const x = r.pos.x + Math.cos(r.yaw) * u, z = r.pos.z - Math.sin(r.yaw) * u;
          assert.ok(r.pos.y + v > world.surfaceAt(x, z), 'ring in ground');
        }
      }
    }
  }
});

test('a simple autopilot collects at least 80% of the rings', () => {
  for (const [name, world] of Object.entries(worlds)) {
    let total = 0, got = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const p = createPickups(new Scene(), { world, random: rng(seed * 77) });
      const f = createFlight(world), s = f.state;
      f.reset(seed * 913, world.surfaceAt(seed * 913, 0) + 30, 0, seed);
      p.spawnCourse(s.pos, s.yaw);
      const first = p.rings[0].pos.clone(), count = p.count;
      const input = { x: 0, y: 0 };
      for (let i = 0; i < 60 * 60; i++) {
        const t = p.next;
        const dx = t.pos.x - s.pos.x, dz = t.pos.z - s.pos.z;
        input.x = Math.max(-1, Math.min(1, -wrap(Math.atan2(-dx, -dz) - s.yaw) * 3));
        input.y = Math.max(-1, Math.min(1, Math.atan2(t.pos.y - s.pos.y, Math.hypot(dx, dz)) * 1.8));
        f.update(1 / 60, input);
        p.update(1 / 60, s.prev, s.pos, s.yaw);
        for (const e of p.events) if (e.type === 'ring') { got++; f.kick(e.golden ? 45 : 16); }
        p.events.length = 0;
        if (!p.rings[0].pos.equals(first)) break; // next course began
      }
      total += count;
    }
    console.log(`${name}: ${got}/${total}`);
    assert.ok(got / total >= 0.8, `${name} ${got}/${total}`);
  }
});

test('combo and score arithmetic', () => {
  const s = createScore();
  assert.equal(s.eat(), 25);
  assert.equal(s.ring(false), 100);
  assert.equal(s.ring(false), 200);
  assert.equal(s.ring(true), 750);
  assert.equal(s.eat(), 75);
  assert.equal(s.score, 1150);
  for (let i = 0; i < 10; i++) s.ring(false);
  assert.equal(s.combo, 8);
  assert.equal(s.maxCombo, 8);
  s.tick(8.9, 0, 0); assert.equal(s.combo, 8);
  s.tick(0.2, 0, 0); assert.equal(s.combo, 0);
  const before = s.score;
  for (let i = 0; i < 600; i++) s.tick(1 / 60, 0, 1);
  assert.equal(s.score - before, 60);
  for (let i = 0; i < 600; i++) s.tick(1 / 60, 1, 0);
  assert.ok(Math.abs(s.score - before - 260) <= 1);
});

test('object counts stay bounded', () => {
  const scene = new Scene(), world = worlds.hills;
  const p = createPickups(scene, { world, random: rng(4) });
  const n = scene.children.length;
  const a = new Vector3(), b = new Vector3();
  for (let i = 0; i < 20000; i++) {
    b.set(0, 40, -i * 3);
    p.update(1 / 60, a, b, Math.sin(i / 300));
    a.copy(b);
    p.events.length = 0;
  }
  assert.equal(scene.children.length, n);
  assert.equal(p.rings.length, RING.MAX);
  assert.ok(p.fish.length <= 48);
});

test('fish pulled in at speed never trail back to the chase camera', () => {
  for (const speed of [70, 110, 170]) for (const fps of [30, 60, 120]) {
    const p = createPickups(new Scene(), { world: worlds.water, random: rng(3) });
    p.spawnCourse(new Vector3(0, 60, 0), 0);
    for (const f of p.fish) f.active = false;
    [[0, 0], [5, 0], [0, 6], [-8, 4]].forEach(([x, y], i) => { p.fish[i].active = true; p.fish[i].pulled = false; p.fish[i].pos.set(x, 60 + y, -120); });
    const prev = new Vector3(0, 60, 0), pos = prev.clone();
    let eaten = 0;
    for (let t = 0; t < 3; t += 1 / fps) {
      prev.copy(pos); pos.z -= speed / fps;
      p.update(1 / fps, prev, pos, 0);
      eaten += p.events.filter((e) => e.type === 'fish').length; p.events.length = 0;
      for (const f of p.fish) if (f.active) assert.ok(f.pos.z - pos.z < 6.01, `fish ${f.pos.z - pos.z} m behind`);
    }
    assert.equal(eaten, 4, `${speed} m/s at ${fps} fps`);
  }
});
