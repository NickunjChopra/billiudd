// Occasional landmarks: windmill, hot-air balloon, stepped ruin, giant yarn ball. One per large cell at most.
import * as THREE from 'three';
import { hash } from './noise.js';
import { blob, cyl, cone, merge, paint, hitCylinder } from './props.js';
import { MEADOW, LAKES, SNOW } from './terrain.js';

const CELL = 900;

export function createLandmarks(scene, terrain) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

  const mill = merge([
    paint(cyl(4, 6.4, 22, 10, 0, -2, 0), '#fff3dc', '#e8cfae'), paint(cone(6, 8, 10, 0, 20, 0), '#e2705a', '#b94f45'),
    paint(box(3, 5, 0.6, 0, 0, 6), '#8a5a44'), paint(blob(1.2, 1.2, 2, 0, 18.5, 4.6, 0), '#8a5a44'),
  ]);
  const sails = [];
  for (let i = 0; i < 4; i++) {
    sails.push(paint(box(0.5, 14, 0.4, 0, 0, 0).rotateZ(i * Math.PI / 2), '#8a5a44'));
    sails.push(paint(box(3.2, 10, 0.2, 1.8, 3.5, 0).rotateZ(i * Math.PI / 2), '#fdf6e8'));
  }
  const blades = merge(sails);

  const balloons = [['#ff8a7a', '#fff0d6'], ['#7ec8e3', '#ffe08a'], ['#c59cf0', '#ffd0e0']].map(([a, b]) => {
    const env = new THREE.SphereGeometry(9, 16, 12);
    const p = env.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) {
      const t = -p.getY(i) / 9, k = 1 - 0.55 * t * t;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * 1.25, p.getZ(i) * k);
    }
    env.computeVertexNormals();
    const stripes = paint(env, a);
    const sp = stripes.attributes.position, sc = stripes.attributes.color, other = new THREE.Color(b);
    for (let i = 0; i < sp.count; i += 3) {
      const ang = Math.atan2(sp.getZ(i) + sp.getZ(i + 1) + sp.getZ(i + 2), sp.getX(i) + sp.getX(i + 1) + sp.getX(i + 2));
      if (Math.floor((ang / Math.PI + 1) * 4) % 2) for (let k = 0; k < 3; k++) sc.setXYZ(i + k, other.r, other.g, other.b);
    }
    return merge([stripes, paint(box(4, 3, 4, 0, -18, 0), '#b07a4f'),
      paint(cyl(0.12, 0.12, 6, 3, -1.8, -15.5, 0), '#6b4636'), paint(cyl(0.12, 0.12, 6, 3, 1.8, -15.5, 0), '#6b4636')]);
  });

  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(paint(box(34 - i * 6, 5, 34 - i * 6, 0, i * 5 - 4, 0), i % 2 ? '#d9c3a5' : '#c7ab92', '#a98f80'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) steps.push(paint(cyl(1.4, 1.7, 9 + sx * 3 + sz, 7, sx * 19, -3, sz * 19, false), '#d9c3a5', '#a98f80'));
  steps.push(paint(box(6, 6, 6, 0, 21, 0), '#d9c3a5'), paint(cone(6, 7, 4, 0, 27, 0).rotateY(Math.PI / 4), '#e2705a'), paint(blob(1.3, 1.3, 1.3, 0, 35, 0), '#ffd24a'));
  const ruin = merge(steps);

  const wraps = [paint(blob(11, 11, 11, 0, 10, 0, 2), '#f06f8f', '#c84a72')];
  for (let i = 0; i < 9; i++) {
    wraps.push(paint(new THREE.TorusGeometry(11.05, 0.55, 4, 28).rotateX(hash(i, 1, 9) * 3).rotateY(hash(i, 2, 9) * 6).translate(0, 10, 0), i % 2 ? '#ff9db5' : '#ffb7c6'));
  }
  const tail = new THREE.CatmullRomCurve3([[9, 3, 4], [16, 0.5, 6], [20, 0.6, 15], [30, 0.4, 14], [36, 0.3, 22]].map((v) => new THREE.Vector3(...v)));
  wraps.push(paint(new THREE.TubeGeometry(tail, 30, 0.8, 5), '#ff9db5'));
  const yarn = merge(wraps);

  const active = new Map(); // key -> landmark
  let lastI = null, lastJ = null, clock = 0;

  function spec(i, j) {
    if (hash(i, j, terrain.seed + 900) > 0.42) return null;
    const x = (i + 0.2 + 0.6 * hash(i, j, terrain.seed + 901)) * CELL;
    const z = (j + 0.2 + 0.6 * hash(i, j, terrain.seed + 902)) * CELL;
    if (Math.abs(x) < 220 && z < 200 && z > -600) return null;
    const b = terrain.biomeIndex(x, z), h = terrain.height(x, z), r = hash(i, j, terrain.seed + 903);
    let type = r < 0.35 ? 'balloon' : b === MEADOW ? (r < 0.75 ? 'mill' : 'yarn') : b === SNOW ? 'yarn' : 'ruin';
    if (type !== 'balloon' && (h < 4 || h > 60)) type = 'balloon';
    if (b === LAKES && type === 'ruin' && h < 6) type = 'balloon';
    return { type, x, z, y: type === 'balloon' ? Math.max(h, 0) + 70 + r * 160 : h, r };
  }

  function make(s) {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(s.type === 'mill' ? mill : s.type === 'yarn' ? yarn : s.type === 'ruin' ? ruin : balloons[Math.floor(s.r * 97) % 3], mat);
    root.add(mesh);
    if (s.type === 'mill') {
      const bl = new THREE.Mesh(blades, mat);
      bl.position.set(0, 18.5, 7);
      root.add(bl);
      s.blades = bl;
      root.rotation.y = s.r * 2 - 1;
    } else root.rotation.y = s.r * 6;
    root.position.set(s.x, s.y, s.z);
    s.root = root;
    scene.add(root);
    return s;
  }

  return {
    update(dt, pos, view, force) {
      clock += dt;
      const i = Math.floor(pos.x / CELL), j = Math.floor(pos.z / CELL);
      if (force || i !== lastI || j !== lastJ) {
        lastI = i; lastJ = j;
        const n = Math.ceil(view / CELL);
        for (const [k, s] of active) {
          if (Math.abs(s.i - i) > n || Math.abs(s.j - j) > n) { scene.remove(s.root); active.delete(k); }
        }
        for (let b = j - n; b <= j + n; b++) for (let a = i - n; a <= i + n; a++) {
          const k = a + ':' + b;
          if (active.has(k)) continue;
          const s = spec(a, b);
          if (s) { s.i = a; s.j = b; active.set(k, make(s)); }
        }
      }
      for (const s of active.values()) {
        s.root.visible = Math.hypot(s.x - pos.x, s.z - pos.z) < view;
        if (s.blades) s.blades.rotation.z += dt * 0.6;
        else if (s.type === 'balloon') s.root.position.y = s.y + Math.sin(clock * 0.5 + s.r * 9) * 3;
      }
    },
    hit(pos, radius, normal) {
      for (const s of active.values()) {
        if (Math.abs(pos.x - s.x) > 40 || Math.abs(pos.z - s.z) > 40) continue;
        const y = s.root.position.y;
        const hit = s.type === 'mill' ? hitCylinder(pos, radius, s.x, y - 2, s.z, y + 27, 5.5, normal)
          : s.type === 'yarn' ? hitCylinder(pos, radius, s.x, y - 1, s.z, y + 20, 10, normal)
            : s.type === 'ruin' ? hitCylinder(pos, radius, s.x, y - 4, s.z, y + 11, 15, normal) || hitCylinder(pos, radius, s.x, y + 11, s.z, y + 33, 6, normal)
              : hitCylinder(pos, radius, s.x, y - 18, s.z, y + 9, 8, normal);
        if (hit) return s.type;
      }
      return null;
    },
    list: () => [...active.values()],
  };
}
