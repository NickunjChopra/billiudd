// Endless world: terrain streaming, props, landmarks, sky, water, clouds.
import * as THREE from 'three';
import { createTerrain, BIOMES } from './terrain.js';
import { createChunks, TIERS, SIZE } from './chunks.js';
import { createProps, hitItems } from './props.js';
import { createLandmarks } from './landmarks.js';
import { createSky, DAY_SECONDS } from './sky.js';
import { createWater } from './water.js';
import { createClouds } from './clouds.js';

export function createWorld(scene, { quality = 'med', seed = 1 } = {}) {
  const terrain = createTerrain(seed);
  const props = createProps(terrain);
  const chunks = createChunks(scene, terrain, props);
  const sky = createSky(scene);
  const water = createWater(scene, sky);
  const clouds = createClouds(scene, sky, terrain.seed);
  const landmarks = createLandmarks(scene, terrain);
  let tier, time = 0.035, whiteout = 0;
  const last = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1), view = new THREE.Vector3();
  const hitResult = { normal: new THREE.Vector3(), kind: '' };

  function applyTier(q) {
    tier = chunks.setTier(q);
    props.uFade.value.set(tier.propFar * 0.8, tier.propFar);
    sky.update(time, 0, tier.view, whiteout);
  }
  applyTier(quality);

  const height = (x, z) => terrain.height(x, z);

  const world = {
    update(dt, camera, focusPos) {
      time = (time + dt / DAY_SECONDS) % 1;
      // stream priority follows movement, else the camera heading
      view.set(focusPos.x - last.x, 0, focusPos.z - last.z);
      if (view.lengthSq() < 0.04 || view.lengthSq() > 1e4) camera.getWorldDirection(view).setY(0);
      if (view.lengthSq() > 1e-6) dir.copy(view).normalize();
      last.copy(focusPos);
      chunks.update(focusPos, dir.x, dir.z);
      landmarks.update(dt, focusPos, tier.view);
      const inside = clouds.update(focusPos, tier.view, camera);
      whiteout += (inside * 0.6 - whiteout) * Math.min(1, dt * 5);
      sky.update(time, dt, tier.view, whiteout);
      water.update(dt, focusPos, tier.view);
    },
    prewarm(pos) {
      chunks.prewarm(pos);
      landmarks.update(0, pos, tier.view, true);
      last.copy(pos);
    },
    heightAt: height,
    surfaceAt: (x, z) => Math.max(height(x, z), 0),
    normalAt(x, z, target = new THREE.Vector3()) {
      if (height(x, z) <= 0) return target.set(0, 1, 0);
      const e = 3;
      return target.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
    },
    biomeAt: (x, z) => BIOMES[terrain.biomeIndex(x, z)],
    // the returned object is reused between calls
    hitProp(pos, radius) {
      const bx = Math.floor(pos.x / SIZE), bz = Math.floor(pos.z / SIZE);
      for (let cz = bz - 1; cz <= bz + 1; cz++) for (let cx = bx - 1; cx <= bx + 1; cx++) {
        const c = chunks.get(cx, cz);
        if (!c?.items) continue;
        const kind = hitItems(c.items, cx * SIZE, cz * SIZE, pos, radius, hitResult.normal);
        if (kind) { hitResult.kind = kind; return hitResult; }
      }
      const kind = landmarks.hit(pos, radius, hitResult.normal);
      if (!kind) return null;
      hitResult.kind = kind;
      return hitResult;
    },
    setQuality(q) {
      if (TIERS[q] === tier || !TIERS[q]) return;
      applyTier(q);
      chunks.prewarm(last, 450); // the rest streams in
      landmarks.update(0, last, tier.view, true);
    },
    get time() { return time; },
    set time(t) { time = ((t % 1) + 1) % 1; sky.update(time, 0, tier.view, whiteout); },
    get phase() { return sky.phase; },
    sunDir: sky.sunDir,
    // diagnostics for tests
    debug: { chunks, clouds, landmarks, terrain },
  };
  return world;
}
