// Ring courses, fish, and score arithmetic.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const RING = { R: 9, OUTER: 11.2, HIT: 11.5, MAX: 8, COMBO_MAX: 8, COMBO_TIME: 9 };
const FISH_MAX = 48;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createScore() {
  let skimAcc = 0, distAcc = 0;
  const s = {
    score: 0, combo: 0, comboT: 0, fish: 0, rings: 0, maxCombo: 0,
    reset() { s.score = s.combo = s.comboT = s.fish = s.rings = s.maxCombo = 0; skimAcc = distAcc = 0; },
    ring(golden) {
      s.combo = Math.min(RING.COMBO_MAX, s.combo + 1);
      s.maxCombo = Math.max(s.maxCombo, s.combo);
      s.comboT = RING.COMBO_TIME;
      s.rings++;
      const p = (golden ? 250 : 100) * s.combo;
      s.score += p;
      return p;
    },
    eat() {
      const p = 25 * Math.max(1, s.combo);
      s.fish++;
      s.score += p;
      return p;
    },
    breakCombo() { s.combo = 0; s.comboT = 0; },
    // metres travelled this step, skim closeness 0..1
    tick(dt, skim01, metres) {
      if (s.comboT > 0 && (s.comboT -= dt) <= 0) s.breakCombo();
      skimAcc += skim01 * 20 * dt;
      distAcc += metres / 10;
      const a = Math.floor(skimAcc), b = Math.floor(distAcc + 1e-9);
      skimAcc -= a; distAcc -= b;
      s.score += a + b;
    },
  };
  return s;
}

function painted(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}

function fishGeometry() {
  const body = painted(new THREE.SphereGeometry(1, 10, 8).scale(0.45, 0.75, 1.15), 0xffc52e);
  const belly = painted(new THREE.SphereGeometry(1, 8, 6).scale(0.47, 0.45, 0.8).translate(0, -0.28, -0.05), 0xfff0b0);
  const tail = painted(new THREE.ConeGeometry(0.75, 0.9, 4).rotateX(-Math.PI / 2).scale(0.3, 1, 1).translate(0, 0, 1.35), 0xff9a1f);
  const fin = painted(new THREE.ConeGeometry(0.35, 0.6, 4).scale(0.3, 1, 1).translate(0, 0.85, 0.1), 0xff9a1f);
  const eyes = [-1, 1].map((k) => painted(new THREE.SphereGeometry(0.16, 6, 5).translate(k * 0.4, 0.15, -0.65), 0x4a2f2a));
  return mergeGeometries([body, belly, tail, fin, ...eyes]);
}

export function createPickups(scene, { world, random = Math.random }) {
  const rand = (a, b) => a + (b - a) * random();

  // Rings: a small pool, each a bright core plus a soft halo.
  const core = new THREE.TorusGeometry(RING.R, 0.85, 8, 40);
  const halo = new THREE.TorusGeometry(RING.R, 2.1, 8, 40);
  const inner = new THREE.TorusGeometry(RING.R * 0.68, 0.5, 6, 32);
  const rings = [];
  for (let i = 0; i < RING.MAX; i++) {
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff4f9a, transparent: true });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false });
    const group = new THREE.Group();
    const extra = new THREE.Mesh(inner, coreMat);
    group.add(new THREE.Mesh(core, coreMat), new THREE.Mesh(halo, haloMat), extra);
    group.visible = false;
    scene.add(group);
    rings.push({ group, extra, coreMat, haloMat, pos: new THREE.Vector3(), yaw: 0, golden: false, active: false, age: 0, pop: 0 });
  }

  // Self-lit in their own colours, so fish stay golden against the light and at night.
  const fishMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  fishMat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.6;');
  };
  const fishMesh = new THREE.InstancedMesh(fishGeometry(), fishMat, FISH_MAX);
  fishMesh.frustumCulled = false;
  fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(fishMesh);
  const fish = Array.from({ length: FISH_MAX }, () => ({ pos: new THREE.Vector3(), active: false, pulled: false, phase: 0 }));
  const dummy = new THREE.Object3D();
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const events = []; // {type:'ring'|'fish', golden, x, y, z}
  const pool = Array.from({ length: 24 }, () => ({ type: '', golden: false, pos: new THREE.Vector3() }));
  let poolI = 0;
  let count = 0, next = 0, time = 0, away = 0, courses = 0, missed = false;

  function emit(type, golden, p) {
    const e = pool[poolI++ % pool.length];
    e.type = type; e.golden = golden; e.pos.copy(p);
    events.push(e);
  }

  // Lowest centre height at which a ring standing at (x,z) clears the ground.
  function floorFor(x, z, yaw) {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let y = world.surfaceAt(x, z) + 15;
    for (let i = -4; i <= 4; i++) {
      const u = (i / 4) * RING.OUTER;
      const drop = Math.sqrt(Math.max(0, RING.OUTER * RING.OUTER - u * u)) + 2;
      for (let k = -1; k <= 1; k++) {
        const s = world.surfaceAt(x + rx * u - Math.sin(yaw) * k * 2.5, z + rz * u - Math.cos(yaw) * k * 2.5);
        y = Math.max(y, s + drop);
      }
    }
    return y;
  }

  function addFish(x, y, z) {
    const f = fish.find((q) => !q.active);
    if (!f) return;
    f.active = true; f.pulled = false; f.phase = x * 0.13 + z * 0.07;
    f.pos.set(x, Math.max(y, world.surfaceAt(x, z) + 3), z);
  }

  function spawnCourse(from, yaw) {
    for (const r of rings) { r.active = false; if (r.pop <= 0) r.group.visible = false; }
    for (const f of fish) f.active = false;
    count = 5 + Math.floor(random() * 4);
    next = 0; away = 0; courses++; missed = false;
    // The first course runs almost straight ahead, so a new player meets rings at once.
    const first = courses === 1;
    const curve = first ? rand(-0.05, 0.05) : rand(-0.2, 0.2);
    const goldAt = courses % 2 === 0 ? 2 + Math.floor(random() * (count - 2)) : -1;
    let x = from.x, z = from.z, y = from.y, heading = yaw;
    for (let i = 0; i < count; i++) {
      const gap = i === 0 ? (first ? 150 : rand(170, 210)) : rand(160, 230);
      const want = rand(18, 45);
      let best = Infinity, bx = 0, by = 0, bz = 0, bh = 0;
      for (let c = 0; c < 5; c++) {
        const off = i === 0 ? (first ? 0 : (c - 2) * 0.12) : curve + (c === 0 ? 0 : (c % 2 ? 1 : -1) * Math.ceil(c / 2) * 0.2);
        const h = heading + off;
        const cx = x - Math.sin(h) * gap, cz = z - Math.cos(h) * gap;
        const min = floorFor(cx, cz, h);
        const surf = world.surfaceAt(cx, cz);
        let cy = clamp(surf + want, y - gap * 0.2, y + gap * 0.2);
        cy = Math.max(min, Math.min(cy, surf + 70));
        let block = 0;
        for (let k = 1; k < 8; k++) {
          const t = k / 8;
          block = Math.max(block, world.surfaceAt(x + (cx - x) * t, z + (cz - z) * t) + 6 - (y + (cy - y) * t));
        }
        const cost = Math.abs(cy - y) + block * 4 + Math.abs(off - curve) * 40;
        if (cost < best) { best = cost; bx = cx; bz = cz; bh = h; by = Math.max(cy, Math.min(cy + block, surf + 70)); }
      }
      const r = rings[i];
      r.pos.set(bx, by, bz);
      r.yaw = bh; r.active = true; r.age = 0; r.pop = 0;
      r.golden = i === goldAt;
      // Fish: an arc on the way to this ring, or a low line over water.
      if (i > 0 && i % 2 === 1) {
        for (let k = 1; k <= 5; k++) {
          const t = k / 6;
          addFish(x + (bx - x) * t, y + (by - y) * t + Math.sin(t * Math.PI) * 7, z + (bz - z) * t);
        }
      } else if (world.heightAt((x + bx) / 2, (z + bz) / 2) < -1) {
        for (let k = 0; k < 5; k++) {
          const t = 0.3 + k * 0.1;
          addFish(x + (bx - x) * t, 4, z + (bz - z) * t);
        }
      }
      x = bx; y = by; z = bz; heading = bh;
    }
  }

  function reset() {
    count = next = courses = 0;
    events.length = 0;
    for (const r of rings) { r.active = false; r.pop = 0; r.group.visible = false; }
    for (const f of fish) f.active = false;
    fishMesh.count = 0;
  }

  function collectRing(r) {
    r.active = false;
    r.pop = 1;
    emit('ring', r.golden, r.pos);
  }

  // Did the path prev -> pos go through the ring?
  function passes(r, a, b) {
    const nx = -Math.sin(r.yaw), nz = -Math.cos(r.yaw);
    const da = (a.x - r.pos.x) * nx + (a.z - r.pos.z) * nz;
    const db = (b.x - r.pos.x) * nx + (b.z - r.pos.z) * nz;
    if (da * db <= 0 && da !== db) {
      v.lerpVectors(a, b, da / (da - db));
      if (v.distanceTo(r.pos) <= RING.HIT) return true;
    }
    // Forgiving: a slanted pass close to the middle counts too.
    w.subVectors(b, a);
    const l2 = w.lengthSq();
    const t = l2 > 0 ? clamp(v.subVectors(r.pos, a).dot(w) / l2, 0, 1) : 0;
    return v.copy(a).addScaledVector(w, t).distanceTo(r.pos) < RING.R * 0.7;
  }

  function update(dt, prev, pos, yaw) {
    const ax = -Math.sin(yaw), az = -Math.cos(yaw);
    time += dt;
    if (count === 0) spawnCourse(pos, yaw);

    for (let i = next; i < count; i++) if (rings[i].active && passes(rings[i], prev, pos)) collectRing(rings[i]);
    while (next < count) {
      const r = rings[next];
      if (!r.active) { next++; continue; }
      const along = (r.pos.x - pos.x) * -Math.sin(r.yaw) + (r.pos.z - pos.z) * -Math.cos(r.yaw);
      if (along < -25) { r.active = false; next++; missed = true; continue; }
      break;
    }
    if (next >= count) spawnCourse(pos, yaw);
    else {
      const r = rings[next];
      const dx = r.pos.x - pos.x, dz = r.pos.z - pos.z;
      const d = Math.hypot(dx, dz);
      const facing = (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / (d || 1);
      away = facing < 0 && d > 90 ? away + dt : 0;
      // Missed one and the rest of the course bends away: lay a fresh one ahead.
      if (d > 420 || away > 2 || (missed && facing < 0.8)) spawnCourse(pos, yaw);
      missed = false;
    }

    for (let i = 0; i < RING.MAX; i++) {
      const r = rings[i];
      const g = r.group;
      if (r.active) {
        r.age += dt;
        const isNext = i === next;
        const grow = 1 - Math.exp(-r.age * 6);
        g.visible = true;
        g.position.copy(r.pos);
        g.rotation.y = r.yaw;
        g.scale.setScalar(grow * (isNext ? 1 + Math.sin(time * 5) * 0.045 : 0.93));
        r.extra.visible = r.golden;
        r.coreMat.color.setHex(r.golden ? 0xffbf0f : isNext ? 0xff3d8f : 0xc77bea);
        r.haloMat.color.setHex(r.golden ? 0xffe680 : 0xffffff);
        r.coreMat.opacity = isNext ? 1 : 0.75;
        r.haloMat.opacity = isNext ? 0.42 : 0.16;
      } else if (r.pop > 0) {
        r.pop = Math.max(0, r.pop - dt * 2.6);
        g.scale.setScalar(1 + (1 - r.pop) * 0.7);
        r.coreMat.opacity = r.pop;
        r.haloMat.opacity = r.pop * 0.5;
        g.visible = r.pop > 0;
      } else g.visible = false;
    }

    let n = 0;
    fishMesh.position.set(Math.round(pos.x), 0, Math.round(pos.z));
    w.subVectors(pos, prev);
    const l2 = w.lengthSq();
    for (const f of fish) {
      if (!f.active) continue;
      // Left behind: drop it before the chase camera flies through it.
      if ((f.pos.x - pos.x) * ax + (f.pos.z - pos.z) * az < -4) { f.active = false; continue; }
      const t = l2 > 0 ? clamp(v.subVectors(f.pos, prev).dot(w) / l2, 0, 1) : 0;
      const d = v.copy(prev).addScaledVector(w, t).distanceTo(f.pos);
      if (d < 13) f.pulled = true;
      // Pulled fish move with the cat while they close in, so they never trail back into the camera.
      if (f.pulled) f.pos.add(w).lerp(pos, 1 - Math.exp(-dt * 12));
      if (d < 4.5 || (f.pulled && f.pos.distanceTo(pos) < 4.5)) { f.active = false; emit('fish', false, f.pos); continue; }
      dummy.position.set(f.pos.x - fishMesh.position.x, f.pos.y + Math.sin(time * 2.5 + f.phase) * 0.4, f.pos.z - fishMesh.position.z);
      dummy.rotation.y = time * 2.6 + f.phase;
      dummy.scale.setScalar(1.35 * (f.pulled ? clamp(f.pos.distanceTo(pos) / 13, 0.35, 1) : 1));
      dummy.updateMatrix();
      fishMesh.setMatrixAt(n++, dummy.matrix);
    }
    fishMesh.count = n;
    fishMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    update, reset, spawnCourse, events, rings, fish,
    get next() { return next < count ? rings[next] : null; },
    get count() { return count; },
  };
}
