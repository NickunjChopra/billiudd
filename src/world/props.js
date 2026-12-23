// Scattered props: shared low-poly geometry, deterministic placement, instancing and colliders.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash, smooth } from './noise.js';
import { SIZE } from './chunks.js';
import { MEADOW, LAKES, AUTUMN, DESERT } from './terrain.js';

const col = new THREE.Color();
export function paint(geo, hex, low) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const a = new THREE.Color(hex), b = new THREE.Color(low ?? hex);
  for (let i = 0; i < p.count; i++) {
    col.copy(b).lerp(a, smooth(0, 0.85, (p.getY(i) - min.y) / (max.y - min.y || 1)));
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// smooth ellipsoid blob
export function blob(rx, ry, rz, x, y, z, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const nx = px / rx, ny = py / ry, nz = pz / rz, l = Math.hypot(nx, ny, nz);
    nor.setXYZ(i, nx / l, ny / l, nz / l);
    p.setXYZ(i, px * rx + x, py * ry + y, pz * rz + z);
  }
  return g;
}
export const cyl = (rt, rb, h, seg, x, y, z, open = true) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(x, y + h / 2, z);
export const cone = (r, h, seg, x, y, z) => new THREE.ConeGeometry(r, h, seg, 1, true).translate(x, y + h / 2, z);
export const merge = (list) => mergeGeometries(list);

const WHITE = '#ffffff', SHADE = '#b9aeb8', TRUNK = '#8a5a44';

function geometries() {
  const G = {};
  G.round = [
    merge([paint(cyl(0.5, 0.8, 4, 5, 0, 0, 0), TRUNK), paint(blob(3.6, 3.4, 3.6, 0, 5.8, 0), WHITE, SHADE),
      paint(blob(2.3, 2.2, 2.3, 1.5, 8.0, 0.6, 0), WHITE, SHADE)]),
    merge([paint(cone(0.9, 4, 3, 0, 0, 0), TRUNK), paint(blob(3.9, 3.9, 3.9, 0, 6, 0, 0), WHITE, SHADE)]),
  ];
  G.tall = [
    merge([paint(cyl(0.35, 0.6, 3, 5, 0, 0, 0), TRUNK), paint(blob(2.7, 4.8, 2.7, 0, 6.6, 0), WHITE, SHADE)]),
    merge([paint(blob(2.9, 5.2, 2.9, 0, 5.4, 0, 0), WHITE, SHADE)]),
  ];
  const pine = (seg, tiers) => {
    const l = [];
    for (let i = 0; i < tiers; i++) {
      const r = 3.6 - i * (2.2 / tiers) - (tiers === 1 ? 0.4 : 0), h = tiers === 1 ? 11 : 4.6;
      l.push(paint(cone(r, h, seg, 0, 1.4 + i * 2.6, 0), '#eef6ff', '#2f6f66'));
    }
    return l;
  };
  G.pine = [merge([paint(cyl(0.4, 0.6, 2, 5, 0, 0, 0), TRUNK), ...pine(7, 3)]), merge(pine(5, 1))];
  const palm = [];
  for (let i = 0; i < 4; i++) palm.push(paint(cyl(0.42 - i * 0.04, 0.5 - i * 0.04, 2.6, 5, i * i * 0.18, i * 2.4, 0), '#b9865a', '#8a5a44'));
  for (let i = 0; i < 6; i++) {
    const f = blob(3.4, 0.35, 1.05, 3, 0, 0, 0);
    f.applyMatrix4(new THREE.Matrix4().makeRotationZ(-0.32));
    f.rotateY((i / 6) * Math.PI * 2).translate(1.7, 10.3, 0);
    palm.push(paint(f, '#62c465', '#2f8f5a'));
  }
  G.palm = [merge(palm), merge(palm)];
  G.bush = [merge([paint(blob(1.7, 1.2, 1.7, 0, 0.7, 0, 0), WHITE, SHADE), paint(blob(1.1, 0.9, 1.1, 1.4, 0.45, 0.5, 0), WHITE, SHADE)])];
  const flowers = [], tufts = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.7 + i * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r;
    flowers.push(paint(blob(0.62, 0.42, 0.62, x, 0.55, z, 0), WHITE));
    tufts.push(paint(blob(0.62, 0.7, 0.62, x * 1.25, 1.2 + (i % 3) * 0.3, z * 1.25, 0), WHITE, '#e8e070'));
    tufts.push(paint(cone(0.3, 1.3, 3, x * 1.25, 0, z * 1.25), '#b9d860', '#6fae4a'));
  }
  G.flowers = [merge(flowers)];
  G.tuft = [merge(tufts)];
  const pad = () => new THREE.CircleGeometry(3, 9, 0.35, Math.PI * 2 - 0.7).rotateX(-Math.PI / 2);
  G.pad = [merge([paint(pad().translate(0, 0.14, 0), '#4fb56a'), paint(pad().scale(0.6, 1, 0.6).rotateY(2.4).translate(3.8, 0.2, 2), '#6cc56a')])];
  G.pad[1] = G.pad[0];
  const lotus = [paint(blob(0.55, 0.5, 0.55, 0, 1.1, 0, 0), '#ffd24a')];
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 6; i++) {
    const f = blob(0.55, 1.35 - ring * 0.25, 0.28, 0, 1.0, 0, 0);
    f.rotateZ(ring ? -0.45 : -1.0).translate(ring ? 0.75 : 1.35, 0, 0).rotateY((i + ring * 0.5) * Math.PI / 3);
    lotus.push(paint(f, ring ? '#ffd0e0' : '#ff8fb8', '#f46d9f'));
  }
  G.lotus = [merge(lotus)];
  G.lotus[1] = G.lotus[0];
  G.rock = [merge([paint(blob(2.4, 1.6, 2.0, 0, 0.8, 0, 0), WHITE, SHADE), paint(blob(1.3, 1.1, 1.3, 1.9, 0.4, 0.8, 0), WHITE, SHADE)])];
  G.rock[1] = G.rock[0];
  const cactus = (s) => merge([
    paint(cyl(0.9, 1, 7, s, 0, 0, 0), '#63b06a', '#3d8455'), paint(blob(0.9, 0.9, 0.9, 0, 7, 0, 0), '#63b06a'),
    paint(cyl(0.5, 0.5, 1.8, s, 1.6, 3, 0).rotateZ(0), '#63b06a', '#3d8455'), paint(blob(1.1, 0.5, 0.5, 1, 3.1, 0, 0), '#4f9a5e'),
    paint(blob(0.5, 0.5, 0.5, 1.6, 4.8, 0, 0), '#63b06a'),
    paint(cyl(0.45, 0.45, 1.6, s, -1.5, 4.2, 0), '#63b06a', '#3d8455'), paint(blob(1, 0.45, 0.45, -0.9, 4.3, 0, 0), '#4f9a5e'),
    paint(blob(0.45, 0.45, 0.45, -1.5, 5.8, 0, 0), '#63b06a'), paint(blob(0.45, 0.35, 0.45, 0, 7.9, 0, 0), '#ff7fa6'),
  ]);
  G.cactus = [cactus(6), cactus(4)];
  const spire = [];
  [[4.6, 6.4, 9, '#c96f45'], [3.6, 4.4, 8, '#e39a5f'], [2.6, 3.4, 8, '#bd6244'], [1.8, 2.4, 6, '#e8ad6c']].reduce((y, [rt, rb, h, c]) => {
    spire.push(paint(cyl(rt, rb, h, 7, 0, y, 0, false), c));
    return y + h;
  }, -1);
  spire.push(paint(blob(3, 2, 3, 0, 31.5, 0, 0), '#d8804f', '#b4573e'));
  const sp = merge(spire);
  G.spire = [sp, sp];
  const arch = [paint(new THREE.TorusGeometry(15, 3.4, 6, 14, Math.PI).scale(1, 1.15, 1), '#e39a5f', '#b4573e'),
    paint(cyl(3.8, 5.2, 4, 7, -15, -3, 0), '#b4573e'), paint(cyl(3.8, 5.2, 4, 7, 15, -3, 0), '#b4573e')];
  const ar = merge(arch);
  G.arch = [ar, ar];
  return G;
}

// colliders: [dx, y0, y1, r] vertical cylinders in prop units
const HIT = {
  round: [[0, 0, 4, 0.8], [0, 2.6, 9.6, 3.2]],
  tall: [[0, 0, 3, 0.6], [0, 2.4, 11, 2.4]],
  pine: [[0, 0, 5, 3], [0, 5, 11, 1.6]],
  palm: [[1, 0, 9, 0.8], [1.8, 9, 11.5, 3.5]],
  rock: [[0, -1, 2.3, 2.2]],
  cactus: [[0, 0, 8, 1.6]],
  spire: [[0, -1, 15, 5], [0, 15, 33, 2.8]],
  arch: [[-15, -3, 11, 4], [15, -3, 11, 4], [-9, 12, 19, 4], [0, 14, 21, 4], [9, 12, 19, 4]],
};
const TINTS = {
  meadowTree: ['#69b852', '#85c95a', '#4fa35c', '#a5cf55', '#f2a9c0'],
  autumnTree: ['#d9482f', '#ee7a2b', '#f5b32f', '#c23a3a', '#e85d2c', '#f0c548', '#9a9b3c'],
  lakeTree: ['#3fae78', '#5cc27a', '#79cc6a'],
  pine: ['#ffffff', '#dfeee8', '#cfe0f0'],
  flowers: ['#ffffff', '#ff9fc0', '#ffe15a', '#c7a6ff'],
  mustard: ['#ffd92e', '#f5c722', '#ffe34d'],
  white: ['#ffffff', '#f4ecec', '#e8e4f4'],
  meadowRock: ['#c3b8ac', '#aea5a0'],
  desertRock: ['#d98a58', '#c06d48', '#e0a066'],
  snowRock: ['#aab4cc', '#c8d4ea'],
  dry: ['#c9a84e', '#a8a455'],
};
const tintColors = Object.fromEntries(Object.entries(TINTS).map(([k, v]) => [k, v.map((h) => new THREE.Color(h))]));

export function createProps(terrain) {
  const geo = geometries();
  const uFade = { value: new THREE.Vector2(600, 720) };
  const uGlow = { value: 0.16 };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // a little self light keeps backlit foliage colourful
  // props shrink into the ground with distance instead of popping
  material.onBeforeCompile = (s) => {
    s.uniforms.uFade = uFade;
    s.vertexShader = 'uniform vec2 uFade;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float away = length((modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz);
  transformed *= 1.0 - smoothstep(uFade.x, uFade.y, away);
#endif`);
    // double sided leaves and pads keep their upward normal
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uGlow;');
    s.uniforms.uGlow = uGlow;
    s.fragmentShader = 'uniform float uGlow;\n' + s.fragmentShader;
  };

  function heightIn(c, lx, lz) {
    const s = c.segs, step = SIZE / s;
    const u = Math.min(lx / step, s - 1e-4), v = Math.min(lz / step, s - 1e-4);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, H = c.heights, o = j * (s + 1) + i;
    // same diagonal as the mesh triangles
    return a + b <= 1
      ? H[o] + (H[o + 1] - H[o]) * a + (H[o + s + 1] - H[o]) * b
      : H[o + s + 2] + (H[o + s + 1] - H[o + s + 2]) * (1 - a) + (H[o + 1] - H[o + s + 2]) * (1 - b);
  }

  function scatter(c, density) {
    const items = [];
    const ox = c.cx * SIZE, oz = c.cz * SIZE, seed = terrain.seed;
    const add = (kind, lx, lz, scale, tint, r, y, sink = 0.3) => {
      const list = tintColors[tint];
      items.push({ kind, x: lx, z: lz, y: y ?? heightIn(c, lx, lz) - sink * scale, s: scale, yaw: r * 40, tint: list[Math.floor(r * 997) % list.length] });
    };
    const grid = (spacing, salt, fn) => {
      const n = Math.round(SIZE / spacing), sp = SIZE / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const gx = c.cx * n + i, gz = c.cz * n + j;
        const keep = hash(gx, gz, seed + salt);
        const lx = (i + 0.1 + 0.8 * hash(gx, gz, seed + salt + 1)) * sp;
        const lz = (j + 0.1 + 0.8 * hash(gx, gz, seed + salt + 2)) * sp;
        const x = ox + lx, z = oz + lz;
        // the opening runway keeps only soft ground detail
        if (salt !== 200 && terrain.opening(x, z) > 0.15) continue;
        // dithered biome choice blends props across borders
        const W = terrain.weights(x, z);
        let pick = hash(gx, gz, seed + salt + 3), b = 0;
        while (b < 4 && pick > W[b]) pick -= W[b++];
        fn(b, x, z, lx, lz, heightIn(c, lx, lz), keep, hash(gx, gz, seed + salt + 4), hash(gx, gz, seed + salt + 5));
      }
    };
    // trees and big things
    grid(15, 100, (b, x, z, lx, lz, h, keep, r, r2) => {
      if (h < 1.8) return;
      const thin = keep / (0.45 + 0.55 * density);
      const s = 0.75 + r2 * 0.65;
      if (b === MEADOW) {
        const grove = terrain.n(x, z, 210, 111);
        if (terrain.fieldAt(x, z) === 0 && thin < smooth(-0.15, 0.5, grove) * 0.75 + 0.04) add('round', lx, lz, s, 'meadowTree', r, h - 0.2);
      } else if (b === LAKES) {
        if (h < 6 && thin < 0.3) add('palm', lx, lz, s, 'white', r, h - 0.3);
        else if (h >= 6 && thin < 0.55) add('round', lx, lz, s * 0.95, 'lakeTree', r, h - 0.3);
      } else if (b === AUTUMN) {
        if (thin < 0.95 && terrain.n(x, z, 260, 112) > -0.6) add(r2 < 0.3 ? 'tall' : 'round', lx, lz, s * 1.22, 'autumnTree', r, h - 0.6);
      } else if (b === DESERT) {
        if (h < 24 && thin < 0.09) add('cactus', lx, lz, s * 1.35, 'white', r);
      } else if (h < 85 && thin < smooth(-0.35, 0.5, terrain.n(x, z, 230, 113)) * 0.6 * (1 - smooth(55, 85, h))) {
        add('pine', lx, lz, s * 1.1, 'pine', r, h - 0.7);
      }
    });
    // ground detail
    grid(13, 200, (b, x, z, lx, lz, h, keep, r, r2) => {
      if (keep > density) return;
      const s = 0.7 + r2 * 0.6;
      if (b === MEADOW) {
        const f = h > 2 ? terrain.fieldAt(x, z) : -1;
        if (f === 1 && terrain.weights(x, z)[MEADOW] > 0.6 && h < 45) add('tuft', lx, lz, s * 1.1, 'mustard', r);
        else if (f === 2 || (f === 0 && r < 0.16)) add('flowers', lx, lz, s, 'flowers', r2, undefined, 0.15);
        else if (f === 0 && r > 0.975 && terrain.opening(x, z) < 0.15) add('bush', lx, lz, s, 'meadowTree', r);
        else if (f === 0 && r > 0.968 && terrain.opening(x, z) < 0.15) add('rock', lx, lz, s * 0.7, 'meadowRock', r2);
      } else if (b === LAKES) {
        const cluster = terrain.n(x, z, 140, 114);
        if (h < -0.8 && cluster > 0.1) {
          if (r < 0.32) add('pad', lx, lz, s, 'white', r2, 0);
          if (r < 0.1) add('lotus', lx, lz, s * 1.2, 'white', r2, 0);
        } else if (h > 2 && r < 0.05) add(r < 0.025 ? 'bush' : 'flowers', lx, lz, s, r < 0.025 ? 'lakeTree' : 'flowers', r2);
      } else if (h > 1.8) {
        if (b === AUTUMN) { if (r < 0.07) add('bush', lx, lz, s, 'autumnTree', r2); else if (r > 0.985) add('rock', lx, lz, s, 'meadowRock', r2); }
        else if (b === DESERT) { if (r < 0.022) add('rock', lx, lz, s * (0.6 + r2), 'desertRock', r2, undefined, 0.5); else if (r > 0.97) add('bush', lx, lz, s * 0.6, 'dry', r2); }
        else if (r < 0.018) add('rock', lx, lz, s * 1.2, 'snowRock', r2, undefined, 0.6);
      }
    });
    // desert spires and arches
    grid(105, 300, (b, x, z, lx, lz, h, keep, r, r2) => {
      if (b !== DESERT || h < 3 || h > 30) return;
      if (keep < 0.2) add('spire', lx, lz, 0.7 + r2 * 0.9, 'white', r);
      else if (keep < 0.3 && lx > 24 && lx < SIZE - 24 && lz > 24 && lz < SIZE - 24) add('arch', lx, lz, 0.9 + r2 * 0.6, 'white', r);
    });
    return items;
  }

  return { geo, material, scatter, uFade };
}

const DETAIL_ONLY = new Set(['bush', 'flowers', 'tuft']);
const dummy = new THREE.Object3D();

export function buildProps(props, chunk, tier) {
  const group = new THREE.Group();
  group.position.set(chunk.cx * SIZE, 0, chunk.cz * SIZE);
  group.matrixAutoUpdate = false;
  group.updateMatrix();
  const byKind = {};
  for (const it of chunk.items) if (tier === 1 || !DETAIL_ONLY.has(it.kind)) (byKind[it.kind] ??= []).push(it);
  for (const kind in byKind) {
    const list = byKind[kind], variants = props.geo[kind];
    const mesh = new THREE.InstancedMesh(variants[tier - 1] ?? variants[0], props.material, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.setScalar(it.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, it.tint);
    }
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
export function disposeProps(group) {
  for (const m of group.children) m.dispose(); // instance buffers only; geometry is shared
}

// returns true and writes the outward normal when a sphere touches the cylinder
export function hitCylinder(pos, radius, x, y0, z, y1, r, normal) {
  const dx = pos.x - x, dz = pos.z - z, d = Math.hypot(dx, dz);
  if (d > r + radius || pos.y > y1 + radius || pos.y < y0 - radius) return false;
  if (pos.y > y1 - 0.5 && d < r) normal.set(0, 1, 0);
  else if (d > 1e-4) normal.set(dx / d, 0.15, dz / d).normalize();
  else normal.set(0, 1, 0);
  return true;
}

export function hitItems(items, ox, oz, pos, radius, normal) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i], hit = HIT[it.kind];
    if (!hit) continue;
    const x = ox + it.x, z = oz + it.z, s = it.s;
    if (Math.abs(pos.x - x) > 22 * s + radius || Math.abs(pos.z - z) > 22 * s + radius) continue;
    const cos = Math.cos(it.yaw), sin = Math.sin(it.yaw);
    for (let k = 0; k < hit.length; k++) {
      const [dx, y0, y1, r] = hit[k];
      if (hitCylinder(pos, radius, x + dx * s * cos, it.y + y0 * s, z - dx * s * sin, it.y + y1 * s, r * s, normal)) return it.kind;
    }
  }
  return null;
}
