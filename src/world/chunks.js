// Terrain chunk streaming: LOD meshes with skirts, resumable time-budgeted builds, pooled geometry.
import * as THREE from 'three';
import { buildProps, disposeProps } from './props.js';

export const SIZE = 320;
export const TIERS = {
  low: { view: 900, segs: [32, 16, 10], near: 120, mid: 450, density: 0.5, propNear: 220, propFar: 480 },
  med: { view: 1300, segs: [48, 24, 12], near: 170, mid: 620, density: 0.75, propNear: 270, propFar: 720 },
  high: { view: 1800, segs: [48, 24, 14], near: 280, mid: 800, density: 1, propNear: 340, propFar: 900 },
};
const key = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
const now = () => performance.now();

function terrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute float strata;\nvarying float vStrata;\nvarying vec3 vLocal;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrata = strata; vLocal = position;');
    // noise lattice is wrapped to the chunk size, so detail is continuous across chunks and precise anywhere
    s.fragmentShader = `varying float vStrata;\nvarying vec3 vLocal;
float tHash(vec2 p){ p = mod(p, 40.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(tHash(i), tHash(i+vec2(1,0)), f.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), f.x), f.y); }\n` +
      s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float blot = tNoise(vLocal.xz / 8.0);
  diffuseColor.rgb *= 0.91 + 0.18 * smoothstep(0.3, 0.7, blot);
  float band = sin(vLocal.y * 0.42 + tNoise(vLocal.xz / 16.0) * 1.6) + 0.6 * sin(vLocal.y * 1.07);
  vec3 layer = mix(vec3(0.72, 0.55, 0.6), vec3(1.18, 1.16, 1.02), smoothstep(-0.35, 0.35, band));
  diffuseColor.rgb *= mix(vec3(1.0), layer, clamp(vStrata, 0.0, 1.0));`);
  };
  return m;
}

export function createChunks(scene, terrain, props) {
  const chunks = new Map(); // key -> { cx, cz, lod, mesh, heights, propTier, propGroup, items }
  const pools = new Map(); // segs -> free meshes
  const indices = new Map(); // segs -> shared index attribute
  const material = terrainMaterial();
  let tier = TIERS.med;
  let queue = [], job = null;
  let lastX = Infinity, lastZ = Infinity, fx = 0, fz = -1;
  const stats = { builds: 0, ms: 0, max: 0, byLod: [[0, 0], [0, 0], [0, 0]] };

  function gridIndex(segs) {
    let attr = indices.get(segs);
    if (attr) return attr;
    const n = segs + 1, idx = [];
    for (let j = 0; j < segs; j++) for (let i = 0; i < segs; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // skirt: vertices n*n + k follow the border loop
    const loop = borderLoop(segs);
    for (let k = 0; k < loop.length; k++) {
      const a = loop[k], b = loop[(k + 1) % loop.length], c = n * n + k, d = n * n + ((k + 1) % loop.length);
      idx.push(a, b, c, b, d, c);
    }
    attr = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    indices.set(segs, attr);
    return attr;
  }
  function borderLoop(segs) {
    const n = segs + 1, l = [];
    for (let i = 0; i < segs; i++) l.push(i);
    for (let j = 0; j < segs; j++) l.push(j * n + segs);
    for (let i = segs; i > 0; i--) l.push(segs * n + i);
    for (let j = segs; j > 0; j--) l.push(j * n);
    return l;
  }

  function takeMesh(segs) {
    const free = pools.get(segs);
    if (free?.length) return free.pop();
    const count = (segs + 1) ** 2 + segs * 4;
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['strata', 1]]) {
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
    }
    g.setIndex(gridIndex(segs));
    g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.userData.segs = segs;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
  function releaseMesh(mesh) {
    scene.remove(mesh);
    let free = pools.get(mesh.userData.segs);
    if (!free) pools.set(mesh.userData.segs, free = []);
    if (free.length < 12) free.push(mesh); else mesh.geometry.dispose();
  }

  function* build(cx, cz, lod) {
    const segs = tier.segs[lod], n = segs + 1, m = segs + 3, step = SIZE / segs;
    const ox = cx * SIZE, oz = cz * SIZE;
    const H = new Float32Array(m * m); // with a one-sample border for seamless normals
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) H[j * m + i] = terrain.height(ox + (i - 1) * step, oz + (j - 1) * step);
      yield;
    }
    const mesh = takeMesh(segs), g = mesh.geometry;
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    const col = g.attributes.color.array, str = g.attributes.strata.array;
    const heights = new Float32Array(n * n);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = j * n + i, c = (j + 1) * m + i + 1, h = H[c];
        heights[v] = h;
        if (h < lo) lo = h;
        if (h > hi) hi = h;
        const dx = (H[c + 1] - H[c - 1]) / (2 * step), dz = (H[c + m] - H[c - m]) / (2 * step);
        const inv = 1 / Math.hypot(dx, 1, dz);
        pos[v * 3] = i * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = j * step;
        nor[v * 3] = -dx * inv; nor[v * 3 + 1] = inv; nor[v * 3 + 2] = -dz * inv;
        str[v] = terrain.color(ox + i * step, oz + j * step, h, 1 - inv, -dz * inv, col, v * 3);
      }
      yield;
    }
    const drop = [8, 16, 34][lod];
    const loop = borderLoop(segs);
    for (let k = 0; k < loop.length; k++) {
      const s = loop[k], d = n * n + k;
      for (let a = 0; a < 3; a++) {
        pos[d * 3 + a] = pos[s * 3 + a]; nor[d * 3 + a] = nor[s * 3 + a]; col[d * 3 + a] = col[s * 3 + a];
      }
      pos[d * 3 + 1] -= drop;
      str[d] = str[s];
    }
    for (const a in g.attributes) g.attributes[a].needsUpdate = true;
    g.boundingSphere.center.set(SIZE / 2, (lo + hi) / 2, SIZE / 2);
    g.boundingSphere.radius = Math.hypot(SIZE * 0.71, (hi - lo) / 2 + drop);
    mesh.position.set(ox, 0, oz);
    mesh.updateMatrix();
    return { mesh, heights, segs };
  }

  // distance from a point to the chunk square
  function dist(cx, cz, x, z) {
    const dx = Math.max(cx * SIZE - x, 0, x - (cx + 1) * SIZE);
    const dz = Math.max(cz * SIZE - z, 0, z - (cz + 1) * SIZE);
    return Math.hypot(dx, dz);
  }
  const lodFor = (d, old) => {
    const h = 40; // hysteresis
    if (d < tier.near + (old === 0 ? h : 0)) return 0;
    if (d < tier.mid + (old === 1 || old === 0 ? h : 0)) return 1;
    return 2;
  };
  const propTierFor = (d, old) => (d < tier.propNear + (old === 1 ? 40 : 0) ? 1 : d < tier.propFar + (old ? 40 : 0) ? 2 : 0);

  function commit(cx, cz, lod, res) {
    const k = key(cx, cz);
    let c = chunks.get(k);
    if (!c) chunks.set(k, c = { cx, cz, lod, mesh: null, heights: null, segs: 0, propTier: 0, propGroup: null, items: null });
    if (c.mesh) releaseMesh(c.mesh);
    c.lod = lod; c.mesh = res.mesh; c.heights = res.heights; c.segs = res.segs;
    c.items = null; // heights changed
    scene.add(c.mesh);
    return c;
  }
  function setProps(c, propTier) {
    if (c.propGroup) { scene.remove(c.propGroup); disposeProps(c.propGroup); c.propGroup = null; }
    c.propTier = propTier;
    if (!propTier) { c.items = null; return; }
    // items are scattered once per geometry resolution so they sit exactly on the current mesh
    c.items ??= props.scatter(c, tier.density);
    c.propGroup = buildProps(props, c, propTier);
    scene.add(c.propGroup);
  }

  function record(ms, lod) {
    stats.builds++; stats.ms += ms; stats.max = Math.max(stats.max, ms);
    stats.byLod[lod][0]++; stats.byLod[lod][1] += ms;
  }

  function plan(x, z) {
    lastX = x; lastZ = z;
    for (const [k, c] of chunks) {
      if (dist(c.cx, c.cz, x, z) > tier.view + 120) {
        setProps(c, 0);
        releaseMesh(c.mesh);
        chunks.delete(k);
      }
    }
    queue = [];
    const r = Math.ceil(tier.view / SIZE) + 1, bx = Math.floor(x / SIZE), bz = Math.floor(z / SIZE);
    for (let cz = bz - r; cz <= bz + r; cz++) for (let cx = bx - r; cx <= bx + r; cx++) {
      const d = dist(cx, cz, x, z);
      if (d > tier.view) continue;
      const c = chunks.get(key(cx, cz));
      const lod = lodFor(d, c?.lod), pt = propTierFor(d, c?.propTier);
      if (c && c.lod === lod && c.propTier === pt) continue;
      const ahead = ((cx + 0.5) * SIZE - x) * fx + ((cz + 0.5) * SIZE - z) * fz;
      queue.push({ cx, cz, lod, pt, pri: d - ahead * 0.35 - (c ? 0 : 600) });
    }
    queue.sort((a, b) => b.pri - a.pri); // pop from the end
  }

  function* work(q) {
    let c = chunks.get(key(q.cx, q.cz));
    if (!c || c.lod !== q.lod || c.segs !== tier.segs[q.lod]) {
      const gen = build(q.cx, q.cz, q.lod);
      let s = gen.next();
      while (!s.done) { yield; s = gen.next(); }
      c = commit(q.cx, q.cz, q.lod, s.value);
      setProps(c, q.pt); // same step: trees never float over a changed mesh
    } else if (c.propTier !== q.pt) setProps(c, q.pt);
  }

  function runSync(q) {
    const t = now();
    const g = work(q);
    while (!g.next().done);
    record(now() - t, q.lod);
  }

  function step(budget) {
    const start = now();
    while (now() - start < budget) {
      if (!job) {
        const q = queue.pop();
        if (!q) return;
        job = { q, gen: work(q), ms: 0 };
      }
      const t = now();
      const done = job.gen.next().done;
      job.ms += now() - t;
      if (done) { record(job.ms, job.q.lod); job = null; }
    }
  }

  // never let the ground under or just ahead of the focus be missing
  function ensure(x, z) {
    const cx = Math.floor(x / SIZE), cz = Math.floor(z / SIZE);
    if (!chunks.has(key(cx, cz))) runSync({ cx, cz, lod: 0, pt: 1 });
  }

  return {
    stats,
    get pending() { return queue.length + (job ? 1 : 0); },
    has: (x, z) => chunks.has(key(Math.floor(x / SIZE), Math.floor(z / SIZE))),
    get: (cx, cz) => chunks.get(key(cx, cz)),
    update(pos, dirX, dirZ, budget = 3) {
      fx = dirX; fz = dirZ;
      if (Math.hypot(pos.x - lastX, pos.z - lastZ) > 60) plan(pos.x, pos.z);
      ensure(pos.x, pos.z);
      ensure(pos.x + fx * 200, pos.z + fz * 200);
      ensure(pos.x + fx * 400, pos.z + fz * 400);
      step(budget);
    },
    // synchronous: everything within radius
    prewarm(pos, radius = tier.view) {
      job = null;
      plan(pos.x, pos.z);
      const keep = [];
      while (queue.length) {
        const q = queue.pop();
        if (dist(q.cx, q.cz, pos.x, pos.z) <= radius) runSync(q); else keep.push(q);
      }
      queue = keep.reverse();
    },
    setTier(name) {
      tier = TIERS[name] ?? TIERS.med;
      job = null; queue = [];
      for (const c of chunks.values()) { setProps(c, 0); releaseMesh(c.mesh); }
      chunks.clear();
      for (const free of pools.values()) for (const m of free) m.geometry.dispose();
      pools.clear();
      lastX = lastZ = Infinity;
      return tier;
    },
  };
}
