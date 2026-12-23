// Node test of the world module's pure behaviour and streaming: node test/world.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWorld } from '../src/world/index.js';

const make = () => createWorld(new THREE.Scene(), { quality: 'med', seed: 1 });
const a = make(), b = make();

// heights: deterministic and finite, near and 500 km out
for (let i = 0; i < 3000; i++) {
  const far = i % 3 === 0 ? 500000 : 0;
  const x = far + Math.sin(i * 12.9898) * 9000, z = -far + Math.sin(i * 78.233) * 9000;
  const h = a.heightAt(x, z);
  assert.ok(Number.isFinite(h) && h > -40 && h < 260, `height ${h} at ${x},${z}`);
  assert.equal(h, b.heightAt(x, z));
  assert.equal(a.surfaceAt(x, z), Math.max(h, 0));
  assert.ok(Math.abs(a.normalAt(x, z).length() - 1) < 1e-6);
}

const seen = new Set();
for (let x = -8000; x <= 8000; x += 200) for (let z = -8000; z <= 8000; z += 200) {
  if (Math.hypot(x, z) <= 8000) seen.add(a.biomeAt(x, z).id);
}
assert.deepEqual([...seen].sort(), ['autumn', 'desert', 'lakes', 'meadow', 'snow']);

// slopes outside the desert mesas stay under 60 degrees
let steep = 0, total = 0;
for (let x = -6000; x < 6000; x += 41) for (let z = -6000; z < 6000; z += 43) {
  if (a.biomeAt(x, z).id === 'desert') continue;
  total++;
  if (a.normalAt(x, z).y < 0.5) steep++;
}
assert.ok(steep / total < 0.003, `steep fraction ${steep / total}`);

// opening: meadow, dry, gentle and clear of anything solid
a.prewarm(new THREE.Vector3(0, 40, 0));
assert.equal(a.biomeAt(0, 0).id, 'meadow');
const p = new THREE.Vector3();
for (let z = 0; z >= -400; z -= 4) for (let x = -30; x <= 30; x += 6) {
  const h = a.heightAt(x, z);
  assert.ok(h > 5 && h < 25, `opening height ${h}`);
  assert.ok(a.normalAt(x, z).y > 0.97, `opening slope at ${x},${z}`);
  for (let y = 0; y <= 45; y += 3) assert.equal(a.hitProp(p.set(x, h + y, z), 1.5), null, `prop at ${x},${y},${z}`);
}

// props collide somewhere outside the runway
let hit = null;
for (let x = -400; x < 400 && !hit; x += 3) for (let z = -400; z < 400 && !hit; z += 3) {
  hit = a.hitProp(p.set(x, a.heightAt(x, z) + 3, z), 1.5);
}
assert.ok(hit && Math.abs(hit.normal.length() - 1) < 1e-6, 'expected a solid prop');

// 60 s at 170 m/s with a weaving course: ground under and 400 m ahead always exists
const camera = new THREE.PerspectiveCamera(), pos = new THREE.Vector3(0, 90, 0);
let worst = 0, sum = 0, yaw = 0;
const dt = 1 / 60, frames = 3600;
for (let i = 0; i < frames; i++) {
  yaw = Math.sin(i / 400) * 1.2 + i / 2500;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  pos.x += fx * 170 * dt; pos.z += fz * 170 * dt;
  camera.position.copy(pos);
  const t = performance.now();
  a.update(dt, camera, pos);
  const ms = performance.now() - t;
  worst = Math.max(worst, ms); sum += ms;
  for (const d of [0, 200, 400]) assert.ok(a.debug.chunks.has(pos.x + fx * d, pos.z + fz * d), `missing chunk ${d} m ahead at frame ${i}`);
}
const s = a.debug.chunks.stats;
console.log(`update ms avg ${(sum / frames).toFixed(2)} max ${worst.toFixed(1)}; chunk build avg ${(s.ms / s.builds).toFixed(2)} ms, by LOD ` +
  s.byLod.map(([n, t]) => `${(t / (n || 1)).toFixed(2)}ms x${n}`).join(', ') + `; backlog ${a.debug.chunks.pending}`);

for (const q of ['low', 'high', 'med']) { a.setQuality(q); a.update(dt, camera, pos); assert.ok(a.debug.chunks.has(pos.x, pos.z)); }
a.time = 0.8; assert.equal(a.phase, 'Night');
a.time = 0.3; assert.equal(a.phase, 'Day');
console.log('world: all checks passed');
