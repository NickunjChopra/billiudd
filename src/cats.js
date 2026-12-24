// The flying cats: model building and animation.
import * as THREE from 'three';
import { OUTLINE, smoothNormals, withOutline, paintFlat, blob, ellipsoid, rings, merge, cloth, tailTube, glowDisc, flameGeometry } from './cats/geo.js';
import { markingTexture, faceTexture, showExpr, patch, edge, mix, rgb, FACE, EXPR } from './cats/paint.js';

export const CATS = [
  { id: 'laddu', name: 'Laddu', blurb: 'Round, ginger and heroic. Naps at supersonic speed.', color: '#f08a2c' },
  { id: 'jamun', name: 'Jamun', blurb: 'A dapper tuxedo who never musses a whisker.', color: '#1fa39a' },
  { id: 'barfi', name: 'Barfi', blurb: 'A fluffy calico with teeny wings and big dreams.', color: '#e8739a' },
  { id: 'chomu', name: 'Chomu', blurb: 'He is the night. He is also late for dinner.', color: '#f2b705' },
  { id: 'lokhand', name: 'Lokhand', blurb: 'Built his own suit. Still scared of the vacuum cleaner.', color: '#d3222f' },
];

const INK = '#4a2f2a';
const PINK = 0xf78ca0;
// Lokhand's suit
const RED = 0xc8202c, DARK_RED = 0x8e1420, GOLD = 0xf5b829, LIGHT_GOLD = 0xffdf7a, GUN = 0x3b3f4c;
const { sin, cos, max, min, abs, exp, sqrt, PI } = Math;
const lerp = THREE.MathUtils.lerp;
const smooth = (a, b, v) => THREE.MathUtils.smoothstep(v, a, b);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const gauss = (v, w) => exp(-((v / w) ** 2));
const unit = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

const LOOKS = {
  laddu: {
    head: [0.73, 0.6, 0.6], body: [0.57, 0.51, 0.52], cheek: 0.11, tuft: 0,
    ear: { w: 0.27, h: 0.44, x: 0.66, tilt: 0.42, round: 0.55 },
    leg: { front: 0.42, hind: 0.35, r: 0.165 },
    tail: { len: 0.95, r: 0.145 },
    face: { eyeX: 0.4, eyeY: -0.045, eyeRx: 0.178, eyeRy: 0.218, iris: ['#2b1612', '#8a4a14', '#f2b23c'], ink: '#4a2a22', lid: '#4a2a22', blush: 'rgba(250,105,100,0.55)' },
    whisker: 0x6a4030,
  },
  jamun: {
    head: [0.65, 0.575, 0.56], body: [0.46, 0.43, 0.55], cheek: 0.05, tuft: 0,
    ear: { w: 0.26, h: 0.56, x: 0.6, tilt: 0.34, round: 0.3 },
    leg: { front: 0.47, hind: 0.41, r: 0.14 },
    tail: { len: 1.25, r: 0.095 },
    face: { eyeX: 0.41, eyeY: -0.03, eyeRx: 0.182, eyeRy: 0.208, iris: ['#2c5a20', '#7fbf2c', '#f4f26a'], rim: '#cfe0a0', ink: '#3a2628', lid: '#d8e6b0', blush: 'rgba(255,110,150,0.5)' },
    whisker: 0xf4f1ea,
  },
  barfi: {
    head: [0.67, 0.59, 0.58], body: [0.52, 0.48, 0.5], cheek: 0.1, tuft: 1,
    ear: { w: 0.26, h: 0.42, x: 0.62, tilt: 0.45, round: 0.45 },
    leg: { front: 0.43, hind: 0.36, r: 0.152 },
    tail: { len: 1.05, r: 0.22 },
    face: { eyeX: 0.4, eyeY: -0.045, eyeRx: 0.178, eyeRy: 0.222, iris: ['#1b2450', '#3567b8', '#8fe0f0'], lash: true, ink: '#4a2a22', lid: '#4a2a22', blush: 'rgba(255,100,135,0.52)' },
    whisker: 0x8a5a48,
  },
  chomu: { // the caped crusader: broad shoulders, tall pointed ears, a cowl marking and a very serious brow
    head: [0.7, 0.585, 0.59], body: [0.6, 0.51, 0.54], cheek: 0.09, tuft: 0,
    ear: { w: 0.215, h: 0.66, x: 0.56, tilt: 0.2, round: 0.06 },
    leg: { front: 0.43, hind: 0.36, r: 0.17 },
    tail: { len: 1.1, r: 0.115 },
    face: { eyeX: 0.4, eyeY: -0.04, eyeRx: 0.185, eyeRy: 0.195, iris: ['#2d4a78', '#7fb4e8', '#eafaff'], rim: '#f4f7ff', brow: '#262733', ink: '#2c2024', lid: '#f4f7ff', blush: 'rgba(255,120,150,0.38)' },
    whisker: 0xe9ebf5,
  },
  lokhand: { // the iron cat: powered suit, gold faceplate, glowing eyes, repulsors on the soles
    head: [0.69, 0.585, 0.59], body: [0.55, 0.49, 0.53], cheek: 0.07, tuft: 0,
    ear: { w: 0.24, h: 0.48, x: 0.62, tilt: 0.3, round: 0.18 },
    leg: { front: 0.43, hind: 0.36, r: 0.158 },
    tail: { len: 1.1, r: 0.12 },
    face: { eyeX: 0.39, eyeY: -0.05, eyeRx: 0.178, eyeRy: 0.19, glow: true, brow: '#f5b829', ink: '#4a1c20', lid: '#bff4ff', blush: 'rgba(255,90,80,0.18)' },
    whisker: GUN,
  },
};

// ---------- coat patterns (unit direction on the part; -Z is the nose end) ----------
const C = {
  orange: rgb(0xf7a445), stripe: rgb(0xd5691f), cream: rgb(0xfff0d2),
  tux: rgb(0x333a4e), white: rgb(0xfbf8f2),
  cowl: rgb(0x2a2b38), dusk: rgb(0x737b93), mist: rgb(0xd3d6e2),
  red: rgb(RED), seam: rgb(DARK_RED), gold: rgb(GOLD), shine: rgb(LIGHT_GOLD), gun: rgb(GUN),
  calico: rgb(0xfff4e2), ginger: rgb(0xf29a3e), cocoa: rgb(0x6b4234),
};
const set = (out, c) => { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; };
// tapered stripe: distance q from centre line, half width w, present where k > 0
const band = (q, w, k) => edge(w * min(1, k) - abs(q), 0.014) * (k > 0 ? 1 : 0);

const HEAD_COAT = {
  laddu(x, y, z, o) {
    set(o, C.orange);
    // forehead "M" running over the crown and down the back of the head
    const crown = smooth(0.4, 0.62, y) + smooth(0.1, 0.5, z) * smooth(-0.45, -0.1, y);
    mix(o, C.stripe, band(x, 0.065, crown));
    mix(o, C.stripe, band(abs(x) - 0.25 - 0.05 * y, 0.052, crown * (z < 0 ? smooth(0.5, 0.7, y) : 1) * smooth(-0.1, 0.3, y)));
    // side cheek stripes
    const side = smooth(0.66, 0.86, abs(x));
    mix(o, C.stripe, band(y + 0.04 - (z + 0.3) * 0.15, 0.048, side * (z < 0.55 ? 1 : 0)));
    mix(o, C.stripe, band(y + 0.26 - (z + 0.3) * 0.15, 0.04, side * (z < 0.45 ? 1 : 0)));
    // muzzle and chin
    if (z < 0) mix(o, C.cream, max(edge(1 - Math.hypot(x / 0.46, (y + 0.4) / 0.27), 0.16), edge(-0.52 - y + 0.25 * x * x, 0.02)));
  },
  jamun(x, y, z, o) {
    set(o, C.tux);
    if (z < 0) {
      const muzzle = edge(1 - Math.hypot(x / 0.47, (y + 0.4) / 0.27), 0.04);
      const blaze = edge(0.02 + max(0, -y + 0.12) * 0.34 - abs(x), 0.012) * edge(0.42 - y, 0.1);
      mix(o, C.white, max(muzzle, blaze, edge(-0.55 - y + 0.3 * x * x, 0.02)));
    }
  },
  barfi(x, y, z, o) {
    set(o, C.calico);
    mix(o, C.ginger, patch(x, y, z, 0.62, 0.55, -0.45, 0.6));
    mix(o, C.cocoa, patch(x, y, z, -0.68, 0.66, -0.12, 0.56));
    mix(o, C.ginger, patch(x, y, z, -0.35, 0.3, 0.9, 0.52));
    mix(o, C.cocoa, patch(x, y, z, 0.55, -0.1, 0.83, 0.48));
  },
};

HEAD_COAT.chomu = (x, y, z, o) => {
  set(o, C.cowl);
  // the cowl stops just below the eyes, so the mouth shows on the pale fur
  if (z < 0.35) mix(o, C.mist, edge(-0.252 + 0.02 * abs(x) - y, 0.012) * edge(0.35 - z, 0.03));
};

// half width of the faceplate at height y: wide at the eyes, narrowing to the chin
const PLATE = [[-1, 0.12], [-0.74, 0.27], [-0.5, 0.42], [-0.24, 0.67], [0.04, 0.73], [0.24, 0.67], [0.4, 0.46], [0.6, 0.3]];
function plateWidth(y) {
  let i = 1;
  while (i < PLATE.length - 1 && y > PLATE[i][0]) i++;
  const [y0, w0] = PLATE[i - 1], [y1, w1] = PLATE[i];
  return lerp(w0, w1, max(0, min(1, (y - y0) / (y1 - y0))));
}
// dark-red panel line along the zero of a signed distance
const seam = (o, d, k = 1, w = 0.022) => mix(o, C.seam, edge(w - abs(d), 0.012) * k);

HEAD_COAT.lokhand = (x, y, z, o) => {
  set(o, C.red);
  const ax = abs(x), front = z < 0.15;
  const top = 0.35 + 0.15 * max(0, 1 - ax / 0.2); // short peak in the middle of the forehead
  const d = front ? min(plateWidth(y) - ax, top - y) : -1;
  // crown seam, from the peak over to the nape
  seam(o, x, y > (front ? top : -0.2) ? 1 : 0, 0.016);
  // round side bolts and a seam across the back of the head
  const bolt = Math.hypot(y + 0.02, z - 0.12);
  if (ax > 0.7) { mix(o, C.gold, edge(0.13 - bolt)); seam(o, bolt - 0.15); }
  seam(o, y + 0.3 - 0.18 * x * x, z > 0.45 ? 1 : 0);
  if (front) {
    mix(o, C.gold, edge(d));
    mix(o, C.shine, edge(1 - Math.hypot(x / 0.2, (y - 0.3) / 0.09), 0.5) * edge(d - 0.04, 0.05));
    seam(o, d, 1, 0.026);
  }
};

const BODY_COAT = {
  lokhand(x, y, z, o) {
    set(o, C.red);
    const ax = abs(x);
    // gunmetal belly (the chest end stays red)
    const belly = min(-0.62 - y, z + 0.5);
    mix(o, C.gun, edge(belly));
    seam(o, belly);
    // gold flank panels
    const flank = min(min(ax - 0.66, 0.34 - z), min(z + 0.55, min(0.36 - y, y + 0.46)));
    mix(o, C.gold, edge(flank));
    seam(o, flank, 1, 0.028);
    // gold back plate tapering into a spine down to the tail
    const half = lerp(0.52, 0.2, smooth(0.25, 0.85, z));
    const spine = y > 0 ? min(half - ax, 0.94 - z) : -1;
    mix(o, C.gold, edge(spine));
    seam(o, spine, 1, 0.028);
    for (const s of [0.72, 0.88]) seam(o, z - s + 0.5 * ax, spine > 0 ? 1 : 0, 0.022);
    // round gold hip plates on the rump cheeks
    const hip = 0.27 - Math.hypot(ax - 0.67, y - 0.14, z - 0.71);
    mix(o, C.gold, edge(hip));
    seam(o, hip, 1, 0.028);
    seam(o, hip - 0.11, 1, 0.02);
    seam(o, x, z > 0.75 && y > -0.6 ? 1 : 0, 0.018);
  },
  chomu(x, y, z, o) {
    set(o, C.dusk);
    mix(o, C.mist, edge(1 - Math.hypot(x / 0.55, (y + 0.55) / 0.6, (z + 0.75) / 0.8), 0.05));
  },
  laddu(x, y, z, o) {
    set(o, C.orange);
    const top = smooth(-0.15, 0.25, y);
    for (const s of [-0.28, 0.14, 0.54]) mix(o, C.stripe, band(z - s - 0.12 * x * x, 0.085, top));
    mix(o, C.cream, edge(-0.42 - y - 0.2 * z, 0.03));
    mix(o, C.cream, edge(1 - Math.hypot(x / 0.55, (y + 0.45) / 0.6, (z + 0.85) / 0.55), 0.05));
  },
  jamun(x, y, z, o) {
    set(o, C.tux);
    mix(o, C.white, edge(1 - Math.hypot(x / 0.55, (y + 0.55) / 0.65, (z + 0.75) / 0.8), 0.04));
    mix(o, C.white, edge(-0.78 - y - 0.1 * z, 0.02));
  },
  barfi(x, y, z, o) {
    set(o, C.calico);
    mix(o, C.ginger, patch(x, y, z, -0.55, 0.7, 0.2, 0.66, 0.08));
    mix(o, C.cocoa, patch(x, y, z, 0.6, 0.55, 0.62, 0.6, 0.08));
    mix(o, C.ginger, patch(x, y, z, 0.8, 0.2, -0.55, 0.42, 0.08));
  },
};

// leg colours: [upper, paw] for front-left(-x), front-right, hind-left, hind-right
const LEGS = {
  lokhand: [[RED, RED], [RED, RED], [RED, RED], [RED, RED]],
  chomu: [[0x737b93, 0x2a2b38], [0x737b93, 0x2a2b38], [0x737b93, 0x2a2b38], [0x737b93, 0x2a2b38]],
  laddu: [[0xf7a445, 0xfff0d2], [0xf7a445, 0xfff0d2], [0xf7a445, 0xfff0d2], [0xf7a445, 0xfff0d2]],
  jamun: [[0x333a4e, 0xfbf8f2], [0x333a4e, 0xfbf8f2], [0x333a4e, 0xfbf8f2], [0x333a4e, 0xfbf8f2]],
  barfi: [[0xfff4e2, 0xfff4e2], [0xf29a3e, 0xfff4e2], [0x6b4234, 0xfff4e2], [0xfff4e2, 0xfff4e2]],
};
const TAIL_COAT = {
  lokhand: (s) => (s > 0.84 ? GUN : (s > 0.24 && s < 0.37) || (s > 0.55 && s < 0.68) ? GOLD : abs(s - 0.12) < 0.02 || abs(s - 0.46) < 0.022 || abs(s - 0.77) < 0.022 ? DARK_RED : RED),
  chomu: (s) => (s > 0.62 ? 0x2a2b38 : 0x737b93),
  laddu: (s) => (s > 0.86 || (s > 0.3 && s < 0.42) || (s > 0.57 && s < 0.69) ? 0xd5691f : 0xf7a445),
  jamun: (s) => (s > 0.84 ? 0xfbf8f2 : 0x333a4e),
  barfi: (s) => (s < 0.3 ? 0xfff4e2 : s < 0.62 ? 0xf29a3e : s < 0.8 ? 0x6b4234 : 0xfff4e2),
};
const EARS = { // [left(-x) , right] outer colour, tip colour
  lokhand: [[RED, GOLD], [RED, GOLD]],
  chomu: [[0x2a2b38, 0x2a2b38], [0x2a2b38, 0x2a2b38]],
  laddu: [[0xf7a445, 0xd5691f], [0xf7a445, 0xd5691f]],
  jamun: [[0x333a4e, 0x333a4e], [0x333a4e, 0x333a4e]],
  barfi: [[0x6b4234, 0x6b4234], [0xf29a3e, 0xf29a3e]],
};

// ---------- shapes ----------
const TUFTS = [[0.97, -0.2, 0.05, 0.17], [0.88, -0.45, -0.05, 0.2], [0.68, -0.69, -0.05, 0.11]];

function headShape(look) {
  const [a, b, c] = look.head;
  const tufts = look.tuft ? TUFTS.flatMap(([x, y, z, k]) => [[unit(x, y, z), k], [unit(-x, y, z), k]]) : [];
  return (d, out) => {
    let r = 1;
    for (const [t, k] of tufts) r += k * exp(-d.distanceToSquared(t) / 0.022);
    const cheek = 1 + look.cheek * gauss(d.y + 0.38, 0.3);
    // soft muzzle
    if (d.z < 0) r += 0.035 * exp(-((d.x / 0.3) ** 2 + ((d.y + 0.32) / 0.2) ** 2));
    return out.set(d.x * a * cheek * r, d.y * b * (d.y < 0 ? 0.94 : 1) * r, d.z * c * r);
  };
}

function bodyShape([a, b, c]) {
  return (d, out) => {
    // pear: narrow chest, big round rump with two soft cheeks
    const k = 0.93 + 0.36 * smooth(-0.35, 0.5, d.z);
    const cheek = d.z > 0 ? 0.13 * exp(-(((abs(d.x) - 0.5) / 0.34) ** 2 + ((d.y + 0.12) / 0.5) ** 2 + ((d.z - 0.8) / 0.4) ** 2)) : 0;
    return out.set(d.x * a * (k + cheek), d.y * b * (k + cheek * 0.5), d.z * c * (1 + cheek));
  };
}

function earGeometry(ear, colors, tufted, lining = 0xffa3b4) {
  const [outer, tip] = colors, seg = 20, rows = 12;
  const pos = [], col = [], idx = [], c = new THREE.Color(), n = seg + 1;
  // v: base(0) to rounded tip(1)
  const profile = (v) => (1 - v ** (1 + ear.round)) ** (0.55 + ear.round * 0.3);
  const points = [];
  for (let i = 0; i <= rows; i++) {
    const v = 1 - (i / rows) ** 1.5; // top to bottom, denser at the tip
    const w = ear.w * profile(v);
    points.push({ v, w });
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * PI * 2, x = cos(a) * w, s = sin(a);
      // flat cupped front (-z), round back
      const z = s < 0 ? s * w * 0.34 + 0.055 * profile(v) * (1 - cos(a) ** 2) : s * w * 0.55;
      pos.push(x, v * ear.h, z);
      c.set(v > 0.7 ? tip : outer);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * n + j;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  shell.setIndex(idx);
  withOutline(smoothNormals(shell));

  // pink inside: a crisp patch lying just in front of the cupped face
  const ip = [], ii = [], m = 8, k = 10;
  for (let i = 0; i <= m; i++) {
    const t = i / m, v = 0.82 - t * 0.74, w = ear.w * profile(v);
    const half = w * 0.68 * sqrt(max(0, min(1, (0.82 - v) / 0.3)));
    for (let j = 0; j <= k; j++) {
      const x = (j / k) * 2 * half - half, u = x / w;
      const z = -sqrt(max(0, 1 - u * u)) * w * 0.34 + 0.055 * profile(v) * (1 - u * u);
      ip.push(x, v * ear.h, z - 0.012);
    }
  }
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < k; j++) {
      const a = i * (k + 1) + j;
      ii.push(a, a + 1, a + k + 1, a + 1, a + k + 2, a + k + 1);
    }
  }
  const inner = new THREE.BufferGeometry();
  inner.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3));
  inner.setIndex(ii);
  inner.computeVertexNormals();
  paintFlat(withOutline(inner, 0), lining);
  const parts = [shell, inner];
  if (tufted) { // fluffy wisps at the base of the inner ear
    for (const [x, rz, h] of [[-0.09, 0.55, 0.17], [0.0, 0.05, 0.2], [0.09, -0.5, 0.16]]) {
      const t = ellipsoid(0.028, h / 2, 0.02, 0xfffaf0, 6, 6);
      t.rotateZ(rz).translate(x, 0.12, -ear.w * 0.28);
      t.attributes.ow.array.fill(0);
      parts.push(t);
    }
  }
  return merge(parts);
}

// Leg hangs along -Y from its pivot; the sole (toe beans, or a repulsor rim) faces -Y.
// suit: { pad } adds a gold joint band and repulsor rim; pad = -1|1 adds a shoulder pad on that side.
function legGeometry(L, r, upper, paw, suit) {
  const row = (y, rx, c, z = 0, rz = rx) => ({ y, rx, rz, z, c });
  const s = -L * 0.56;
  const list = [
    row(r * 0.9, 0.001, upper), row(r * 0.66, r * 0.68, upper), row(0, r * 1.02, upper), row(-L * 0.3, r * 0.92, upper),
    row(s, r * 0.88, upper), ...(suit ? [row(s, r * 1.04, GOLD), row(-L * 0.68, r * 1.12, GOLD, -r * 0.1, r * 1.18)] : []),
    row(suit ? -L * 0.68 : s, r * (suit ? 0.98 : 0.88), paw, suit ? -r * 0.1 : 0), row(-L * 0.7, r * 1.02, paw, -r * 0.14, r * 1.1),
    row(-L * 0.84, r * 1.14, paw, -r * 0.24, r * 1.26), row(-L * 0.95, r * 1.02, paw, -r * 0.24, r * 1.14),
    row(-L, r * 0.72, paw, -r * 0.22, r * 0.82), row(-L - 0.008, 0.001, paw, -r * 0.22),
  ];
  const parts = [rings(list, 14)];
  if (suit) {
    const rim = new THREE.TorusGeometry(r * 0.66, r * 0.17, 5, 16);
    rim.rotateX(PI / 2).translate(0, -L - 0.012, -r * 0.22);
    rim.deleteAttribute('uv');
    parts.push(paintFlat(withOutline(smoothNormals(rim), 0), GUN));
    if (suit.pad) parts.push(ellipsoid(r * 0.82, r * 0.68, r * 1.04, GOLD, 10, 8).translate(suit.pad * r * 0.56, r * 0.22, 0));
    return merge(parts);
  }
  const bean = (x, z, rx, rz) => {
    const b = ellipsoid(r * rx, r * 0.16, r * rz, PINK, 8, 6);
    b.attributes.ow.array.fill(0);
    b.translate(x * r, -L - 0.006, z * r);
    parts.push(b);
  };
  bean(0, -0.02, 0.4, 0.32);
  bean(-0.46, -0.52, 0.17, 0.19); bean(0, -0.72, 0.17, 0.19); bean(0.46, -0.52, 0.17, 0.19);
  return merge(parts);
}

// Small feathered wing growing towards +x.
function wingGeometry() {
  const part = (len, w, x, y, z, rz, color) => {
    const g = ellipsoid(len, 0.05, w, color, 12, 8);
    g.translate(len * 0.85, 0, 0).rotateY(rz).translate(x, y, z);
    return g;
  };
  return merge([
    part(0.36, 0.14, 0, 0.03, -0.06, 0.2, 0xffffff),
    part(0.33, 0.12, 0, 0.0, 0.1, -0.08, 0xfbf3ff),
    part(0.26, 0.115, 0, -0.03, 0.23, -0.4, 0xeee4fb),
  ]);
}

function faceGeometry(shape) {
  const nx = 28, ny = 22, pos = [], uv = [], idx = [];
  const d = new THREE.Vector3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const at = (dx, dy, out) => {
    const s = sqrt(dx * dx + dy * dy), k = s > 0.96 ? 0.96 / s : 1;
    d.set(dx * k, dy * k, -sqrt(1 - (s * k) ** 2));
    return shape(d, out);
  };
  for (let j = 0; j <= ny; j++) {
    const v = j / ny, dy = FACE.y0 + v * (FACE.y1 - FACE.y0);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx, dx = FACE.x * (1 - 2 * u);
      at(dx, dy, p); at(dx + 0.01, dy, a).sub(p); at(dx, dy + 0.01, b).sub(p);
      const n = b.cross(a).normalize();
      if (n.z > 0) n.negate();
      p.addScaledVector(n, 0.009);
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const q = j * (nx + 1) + i;
      idx.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function whiskerGeometry(shape) {
  const parts = [], p = new THREE.Vector3();
  for (const side of [-1, 1]) {
    [[-0.2, 0.09], [-0.31, -0.01], [-0.42, -0.11]].forEach(([dy, lift]) => {
      shape(unit(side * 0.74, dy, -0.66), p);
      const root = p.clone();
      const tip = new THREE.Vector3(root.x + side * 0.36, root.y + lift, root.z + 0.04);
      const mid = root.clone().lerp(tip, 0.5); mid.z -= 0.09; mid.y += 0.03;
      const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(root, mid, tip), 7, 0.0095, 4);
      const pp = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i <= 7; i++) { // taper
        g.parameters.path.getPointAt(i / 7, c);
        for (let j = 0; j <= 4; j++) {
          const k = i * 5 + j;
          v.fromBufferAttribute(pp, k).sub(c).multiplyScalar(1 - 0.8 * (i / 7)).add(c);
          pp.setXYZ(k, v.x, v.y, v.z);
        }
      }
      g.deleteAttribute('uv');
      parts.push(paintFlat(withOutline(g, 0), 0xffffff));
    });
  }
  return merge(parts);
}

// ---------- materials ----------
function makeKit() {
  const owned = new Set();
  const own = (o) => (owned.add(o), o);
  const ramp = own(new THREE.DataTexture(new Uint8Array([150, 212, 255]), 3, 1, THREE.RedFormat));
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  const toon = (p) => own(new THREE.MeshToonMaterial({ gradientMap: ramp, ...p }));
  const outline = own(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
  outline.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute float ow;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * ow;');
  };
  const vc = toon({ vertexColors: true });
  // mesh plus its inverted hull, sharing the geometry
  const part = (geo, mat = vc, parent) => {
    const mesh = new THREE.Mesh(own(geo), mat);
    mesh.add(new THREE.Mesh(geo, outline));
    parent?.add(mesh);
    return mesh;
  };
  return { own, toon, vc, part, dispose: () => { owned.forEach((o) => o.dispose()); owned.clear(); } };
}

export function createCat(id) {
  const info = CATS.find((c) => c.id === id) ?? CATS[0];
  id = info.id;
  const look = LOOKS[id];
  const kit = makeKit();
  const group = new THREE.Group();
  group.name = `cat-${id}`;
  const rig = new THREE.Group();
  group.add(rig);

  const shape = headShape(look);
  const iron = id === 'lokhand';
  const skin = (coat, w, h) => kit.toon({ map: kit.own(markingTexture(w, h, coat[id])) });

  // ----- head -----
  const head = new THREE.Group();
  head.rotation.order = 'YXZ';
  rig.add(head);
  kit.part(blob(52, 36, shape), skin(HEAD_COAT, 512, 256), head);
  const faceTex = kit.own(faceTexture(look.face));
  showExpr(faceTex, EXPR.open);
  head.add(new THREE.Mesh(kit.own(faceGeometry(shape)), kit.toon({
    map: faceTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: iron ? 0.55 : 0.22,
  })));
  const whiskerMat = kit.own(new THREE.MeshBasicMaterial({ color: look.whisker }));
  head.add(new THREE.Mesh(kit.own(whiskerGeometry(shape)), whiskerMat));
  const ears = [-1, 1].map((side, i) => {
    const e = kit.part(earGeometry(look.ear, EARS[id][i], id === 'barfi', iron ? GOLD : undefined), kit.vc, head);
    shape(unit(side * look.ear.x, 0.72, -0.04), e.position).multiplyScalar(0.9);
    e.userData.side = side;
    e.rotation.order = 'ZXY';
    return e;
  });

  // ----- body -----
  const body = kit.part(blob(32, 24, bodyShape(look.body)), iron ? skin(BODY_COAT, 512, 256) : skin(BODY_COAT, 256, 128), rig);

  // ----- legs -----
  const legs = [], flames = [];
  // unlit parts for anything that glows
  const glowMat = iron && kit.own(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const flameMat = iron && kit.own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const soleGeo = iron && kit.own(glowDisc(look.leg.r * 0.62).rotateX(-PI / 2));
  const flameGeo = iron && kit.own(flameGeometry(look.leg.r * 0.74));
  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const [upper, paw] = LEGS[id][legs.length];
      const L = front ? look.leg.front : look.leg.hind;
      const r = look.leg.r * (front ? 1 : 1.08);
      const leg = kit.part(legGeometry(L, r, upper, paw, iron && { pad: front ? side : 0 }), kit.vc, rig);
      if (iron) {
        const sole = new THREE.Mesh(soleGeo, glowMat);
        sole.position.set(0, -L - 0.022, -r * 0.22);
        leg.add(sole);
        if (!front) {
          const f = new THREE.Mesh(flameGeo, flameMat);
          f.position.copy(sole.position);
          leg.add(f);
          flames.push(f);
        }
      }
      leg.rotation.order = 'YXZ';
      leg.userData = { front, side };
      legs.push(leg);
    }
  }

  // ----- tail -----
  const bushy = id === 'barfi';
  const tailR = (s) => {
    s = max(0, min(1, s));
    const swell = bushy ? 0.42 + 0.66 * sin(min(1, s * 0.93 + 0.02) * PI) ** 0.7 + 0.04 * abs(sin(s * 24)) : 1.05 - 0.22 * s;
    return look.tail.r * swell * sqrt(max(0, 1 - smooth(bushy ? 0.74 : 0.86, 1, s) ** 2));
  };
  const tailGeo = tailTube(30, 14, TAIL_COAT[id], tailR);
  const tail = kit.part(tailGeo, kit.vc, rig);
  tail.frustumCulled = tail.children[0].frustumCulled = false;

  // ----- accessories -----
  const acc = {};
  const caped = id === 'laddu' || id === 'chomu', hero = id === 'chomu';
  if (id !== 'barfi') {
    const clothMat = kit.toon({ vertexColors: true, side: THREE.DoubleSide });
    const main = iron ? GOLD : hero ? 0x343655 : caped ? 0xe8373f : 0x1fb0a6;
    // neck wrap: a fat torus hugging the chest
    const ring = new THREE.TorusGeometry(1, caped ? 0.12 : iron ? 0.115 : 0.21, 8, 28);
    ring.scale(look.body[0] * 0.87, look.body[1] * 0.87, caped || iron ? 0.36 : 0.4);
    ring.deleteAttribute('uv');
    paintFlat(withOutline(smoothNormals(ring)), main);
    acc.neck = kit.part(ring, kit.vc, rig);
    const make = (cols, len) => {
      const m = new THREE.Mesh(kit.own(cloth(cols, len, main, hero ? 0x6a6fb0 : caped ? 0x7e2430 : 0x14605f)), clothMat);
      m.frustumCulled = false;
      rig.add(m);
      return m;
    };
    if (iron) {
      // arc reactors: a big one on the chest, a small one on the upper back
      const reactor = (R, parent) => {
        const rim = new THREE.TorusGeometry(R, R * 0.24, 6, 20);
        rim.deleteAttribute('uv');
        paintFlat(withOutline(smoothNormals(rim)), GUN);
        const mesh = kit.part(rim, kit.vc, parent);
        mesh.add(new THREE.Mesh(kit.own(glowDisc(R * 0.96)), glowMat));
        return mesh;
      };
      acc.reactor = reactor(0.125, rig);
      const back = reactor(0.115, body), at = bodyShape(look.body);
      const p = at(unit(0, 1, 0.3), new THREE.Vector3()), q = at(unit(0, 1, 0.6), new THREE.Vector3());
      back.position.copy(p).add(q).multiplyScalar(0.5).y += 0.045;
      back.rotation.x = PI / 2 - Math.atan2(q.y - p.y, q.z - p.z) + 0.4; // raised on the back, tipped towards the chase camera
    } else if (hero) {
      // enough columns for the scalloped hem
      acc.cape = make([-1, -0.94, -0.94, -0.84, -0.72, -0.6, -0.48, -0.4, -0.333, -0.26, -0.16, 0, 0.16, 0.26, 0.333, 0.4, 0.48, 0.6, 0.72, 0.84, 0.94, 0.94, 1], 12);
      // chest badge: a little cat head on gold
      const ear = (s) => ellipsoid(0.02, 0.042, 0.016, 0x2a2b38, 8, 6).rotateZ(-s * 0.3).translate(s * 0.042, 0.036, -0.05);
      acc.button = kit.part(merge([ellipsoid(0.165, 0.105, 0.045, 0xffc928, 16, 10), ellipsoid(0.07, 0.048, 0.02, 0x2a2b38, 12, 8).translate(0, -0.008, -0.045), ear(-1), ear(1)]), kit.vc, rig);
      // utility belt, fixed to the body so it wobbles along
      const belt = new THREE.TorusGeometry(1, 0.075, 8, 36);
      belt.scale(look.body[0] * 1.15, look.body[1] * 1.15, 0.8);
      belt.deleteAttribute('uv');
      paintFlat(withOutline(smoothNormals(belt)), 0xffc928);
      kit.part(belt, kit.vc, body).position.z = 0.2;
      kit.part(ellipsoid(0.1, 0.05, 0.085, 0xffe27a), kit.vc, body).position.set(0, -look.body[1] * 1.19, 0.2);
    } else if (caped) {
      acc.cape = make([-1, -0.92, -0.92, -0.62, -0.3, 0, 0.3, 0.62, 0.92, 0.92, 1], 12);
      acc.button = kit.part(ellipsoid(0.085, 0.085, 0.05, 0xffcf3f), kit.vc, rig);
    } else {
      acc.ends = [make([-1, -0.74, -0.74, 0, 0.74, 0.74, 1], 14), make([-1, -0.74, -0.74, 0, 0.74, 0.74, 1], 14)];
      const lobe = (s) => {
        const g = ellipsoid(0.125, 0.085, 0.05, 0xe8486a, 12, 8);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.35 + 0.65 * smooth(-0.11, 0.1, s * p.getX(i))));
        smoothNormals(g);
        return g.translate(s * 0.11, 0, 0);
      };
      acc.button = kit.part(merge([lobe(-1), lobe(1), ellipsoid(0.048, 0.055, 0.06, 0xc02e52)]), kit.vc, rig);
    }
  } else {
    acc.wings = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      const g = wingGeometry();
      if (side < 0) {
        g.scale(-1, 1, 1);
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
      kit.part(g, kit.vc, pivot);
      pivot.userData.side = side;
      rig.add(pivot);
      return pivot;
    });
  }

  // ----- animation state -----
  let m = -1; // 0 pose .. 1 fly
  let clock = 0, straight = 0, glance = 0, glanceSide = 1, blinkIn = 2.2, blink = 0, phase = 0, wag = 0;
  let jiggle = 0, jiggleV = 0, wasHappy = 0, wasTumble = 0, wasPitch = 0; // squash spring
  let peek = 0, steer = 0, happy = 0, tumble = 0, speed = 0, expr = EXPR.open;
  const tailBase = new THREE.Vector3();
  let st = null;

  const tailChain = (s, out) => {
    const wave = sin(wag - s * 4.2) * (0.14 + 0.3 * s);
    const jamun = id === 'jamun';
    // fly: streams back and curls up; pose: sweeps round to one side and curls up
    let elF = bushy ? 0.1 + 0.95 * s : jamun ? 0.2 + 0.2 * s + 1.5 * s ** 3 : 0.25 + 0.8 * s;
    let elP = -0.15 + (bushy ? 1.7 : 1.55) * s * s;
    const el = lerp(elP, elF, m) + cos(wag * 0.8 - s * 3) * 0.14 * m + st.pitch * 0.25 * m;
    const yaw = lerp(1.25 + 0.7 * s * s + wave * 0.5, wave * 0.8 + steer * 0.9 * s + 0.3 + (jamun ? 1.3 : bushy ? 1.35 : 1.45) * s, m) + sin(clock * 22 - s * 5) * tumble * 0.8;
    out.set(sin(yaw) * cos(el), sin(el), cos(yaw) * cos(el));
  };

  const capeShape = (u, v, out) => {
    const [a, b] = look.body;
    if (hero) v *= 1.08 - 0.24 * abs(cos(u * 1.5 * PI)); // three scallops with pointed tips
    const f = sin(phase * 2.2 - v * 5.5 + u * 1.3) * (0.02 + 0.075 * v) * (0.5 + speed);
    const w = a * (0.64 + (hero ? 1.15 : 0.8) * v);
    const x = u * w;
    // fly: drapes over the back and lifts off behind
    const fy = b * 1.02 - u * u * (0.2 - 0.14 * v) + 0.14 * sin(v * 2.6) + v * 0.02 + f - 0.14 * peek * sin(v * 3);
    const fz = -0.04 + v * 1.1;
    // pose: hangs from the shoulders behind the sitting cat
    const py = 0.02 - v * 0.76 + f * 0.3;
    const pz = 0.34 + 0.46 * sin(v * 1.9) - u * u * 0.24 * (1 - 0.6 * v) + f * 0.4;
    out.set(x * lerp(1.15 + 0.55 * v, 1, m), lerp(py, fy, m), lerp(pz, fz, m));
  };
  let endSide = -1;
  const endShape = (u, v, out) => {
    const [a, b] = look.body, s = endSide;
    const long = s < 0 ? 1 : 0.8;
    const f = sin(phase * 2 - v * 6 + s * 1.7) * 0.11 * v * (0.5 + speed);
    const w = 0.085 + 0.035 * v;
    const fx = s * (a * 0.7 + 0.42 * sin(v * 2.2)) + u * w * 0.8 + f * 0.5 - steer * v * 0.2;
    const fy = b * 0.75 + (0.5 - 0.6 * peek) * v * long + f - u * w * s * 0.7;
    const fz = -0.06 + v * 0.85 * long;
    const px = s * (a * 0.72 + 0.34 * v * long) + u * w * 0.8 + f * 0.25;
    const py = -0.1 - 0.42 * v * long + u * w * 0.55 * s + f * 0.6;
    const pz = -0.12 + 0.2 * v;
    out.set(lerp(px, fx, m), lerp(py, fy, m), lerp(pz, fz, m));
  };

  function update(dt, state) {
    st = state;
    dt = min(dt, 0.05);
    const target = state.mode === 'pose' ? 0 : 1;
    m = m < 0 ? target : m + (target - m) * min(1, dt * 5);
    const k = min(1, dt * 8);
    const steerStep = ((state.steerX || 0) - steer) * k;
    steer += steerStep;
    speed += ((state.speed01 || 0) - speed) * k;
    happy = state.happy || 0;
    tumble = state.tumble || 0;
    const pitch = state.pitch || 0;
    clock += dt;

    // Squishy: turns, dives, rings and bumps set the belly wobbling.
    if (happy > wasHappy + 0.3) jiggleV += 7;
    if (tumble > wasTumble + 0.3) jiggleV += 13;
    jiggleV += (abs(steerStep) * 5 + abs(pitch - wasPitch) * 9) * m;
    wasHappy = happy; wasTumble = tumble; wasPitch = pitch;
    for (let i = 0; i < 4; i++) { // small steps keep the spring stable at low frame rates
      jiggleV += (-190 * jiggle - 5.5 * jiggleV) * dt / 4;
      jiggle += jiggleV * dt / 4;
    }
    const j = max(-0.7, min(0.7, jiggle));
    phase += dt * (5 + 7 * speed);
    wag += dt * lerp(2.4, 4 + 5 * speed, m);

    // glance back after a long straight stretch
    if (m > 0.9 && abs(state.steerX || 0) < 0.2 && abs(pitch) < 0.25 && !tumble) straight += dt;
    else { straight = 0; glance = min(glance, 0.2); }
    if (straight > 7 && glance <= 0) { glance = 1.2; straight = 0; }
    glance = max(0, glance - dt);
    const g = (peek = smooth(0, 0.28, glance) * smooth(0, 0.28, 1.2 - glance));

    blinkIn -= dt;
    if (blinkIn <= 0) { blink = 0.13; blinkIn = 2.2 + Math.random() * 3; }
    blink -= dt;

    const next = tumble > 0.45 ? EXPR.ouch : tumble > 0.02 ? EXPR.wide : happy > 0.15 ? EXPR.happy : blink > 0 ? EXPR.blink : EXPR.open;
    if (next !== expr) showExpr(faceTex, (expr = next));

    const t = state.t ?? clock;
    const breathe = sin(t * 2.3);
    const wiggle = sin(clock * 17) * happy;
    const flail = min(1, tumble * 1.6);

    rig.position.y = breathe * 0.035;
    rig.rotation.z = wiggle * 0.12;
    rig.scale.set(1 + j * 0.14, 1 - j * 0.16, 1 + j * 0.05);

    // head
    head.position.set(-glanceSide * 0.22 * g, lerp(0.51, 0.23, m) + breathe * 0.012 + 0.3 * g, lerp(-0.08, -0.57, m) + 0.1 * g);
    head.rotation.y = -steer * 0.34 * (1 - g) + glanceSide * 2.8 * g;
    head.rotation.x = lerp(-0.02, pitch * 0.2, m) + 0.2 * g + happy * 0.06;
    head.rotation.z = -steer * 0.14 + wiggle * 0.14 + glanceSide * 0.12 * g + sin(clock * 19) * tumble * 0.3 + sin(t * 0.7) * 0.05 * (1 - m);

    for (const e of ears) {
      const s = e.userData.side;
      const twitch = max(0, sin(t * 1.3 + s * 2) - 0.96) * 5;
      e.rotation.z = -s * (look.ear.tilt + 0.14 * speed * m + 0.25 * flail + twitch * 0.12);
      e.rotation.x = 0.06 + 0.42 * speed * m * (1 - g) + 0.3 * flail - 0.08 * happy;
    }

    const [a, b, c] = look.body;
    const rear = 2 * c - 0.44; // the chest stays under the head, so a shorter body moves the rump forward
    body.position.set(0, lerp(0.95 * c - 0.88, -0.06, m), lerp(0.14, c - 0.44, m));
    body.rotation.x = lerp(1.2, 0, m);
    body.rotation.y = steer * 0.08 * m + sin(phase * 0.5) * 0.05 * m;
    body.rotation.z = sin(phase * 0.5 + 0.8) * 0.05 * m + wiggle * 0.1;
    body.scale.set(1 + breathe * 0.012 + j * 0.1, 1 + breathe * 0.02 - j * 0.1, 1);

    for (const leg of legs) {
      const { front, side } = leg.userData;
      const paddle = sin(phase + (front ? 0 : 2.2) + (side > 0 ? PI : 0));
      let px, py, pz, rx, rz;
      if (front) {
        px = side * lerp(a * 0.42, a * 0.82, m); py = lerp(-0.86 + look.leg.front, -0.2, m); pz = lerp(-0.29, -0.3, m);
        rx = lerp(0.04, 1.42 + pitch * 0.2, m) + paddle * 0.1 * m;
        rz = side * lerp(0.02, 0.62, m);
      } else {
        px = side * lerp(a * 0.95, a * 0.74, m); py = lerp(-0.68, -0.14, m); pz = lerp(-0.02, rear - 0.14, m);
        rx = lerp(1.5, -1.42 + pitch * 0.2, m) + paddle * 0.12 * m;
        rz = side * lerp(0.36, 0.22, m);
      }
      if (flail > 0) {
        rx += sin(clock * 21 + side * 2 + (front ? 0 : 1.5)) * 1.0 * flail;
        rz += (side * 0.5 + sin(clock * 17 + (front ? 2 : 0)) * 0.5) * flail;
      }
      if (happy > 0 && front) { rx += abs(sin(clock * 9 + side)) * 0.35 * happy; rz += side * 0.2 * happy; }
      leg.position.set(px, py, pz);
      leg.rotation.set(rx, 0, rz);
    }

    tailBase.set(0, lerp(-0.6, 0.12, m), lerp(0.4, rear - 0.12, m));
    tailGeo.userData.update(tailBase, look.tail.len, tailChain);

    if (acc.neck) {
      acc.neck.position.set(0, lerp(-0.1, -0.035, m), lerp(0.07, -0.08, m));
      acc.neck.rotation.x = lerp(PI / 2 - 0.12, 0.1, m);
    }
    if (acc.cape) {
      acc.cape.geometry.userData.update(capeShape);
      acc.button.position.set(0, lerp(-0.13, -0.36, m), lerp(-a * 0.93 - 0.03, -0.14, m));
    }
    if (acc.ends) {
      acc.ends.forEach((e, i) => { endSide = i ? 1 : -1; e.geometry.userData.update(endShape); });
      acc.button.position.set(0, lerp(-0.17, -b * 0.93, m), lerp(-a - 0.07, -0.2, m));
      acc.button.rotation.x = lerp(0, -0.9, m);
    }
    if (acc.reactor) {
      acc.reactor.position.set(0, lerp(-0.27, -0.4, m), lerp(-a * 0.93 - 0.05, -0.2, m));
      acc.reactor.rotation.x = lerp(-0.12, -0.9, m);
    }
    for (let i = 0; i < flames.length; i++) { // repulsors: longer and brighter with speed
      const f = flames[i];
      const flicker = 1 + 0.09 * sin(clock * 43 + i * 2) + 0.06 * sin(clock * 71 + i);
      const sputter = tumble > 0.02 ? max(0, sin(clock * 37 + i * 2.6)) : 1;
      const len = lerp(0.35, 1.1, max(0, min(1, speed))) * flicker * sputter * m;
      f.visible = m > 0.03 && len > 0.02;
      f.scale.set(0.85 + 0.25 * speed, len, 0.85 + 0.25 * speed);
      flameMat.opacity = 0.8 + 0.2 * speed;
    }
    if (acc.wings) {
      const flap = sin(clock * lerp(5, 9 + 5 * speed, m) + 0.6);
      for (const w of acc.wings) {
        const s = w.userData.side;
        w.position.set(s * a * 0.6, lerp(-0.14, b * 0.8, m), lerp(0.42, 0.2, m));
        w.rotation.set(lerp(1.15, 0.72, m), -s * lerp(0.15, 0.2, m), s * (lerp(0.45, 0.5, m) + flap * 0.4 * (1 + flail)));
      }
    }
  }

  update(0, { t: 0, steerX: 0, pitch: 0, speed01: 0, tumble: 0, happy: 0, mode: 'pose' });
  m = -1; // the first real update snaps to its mode

  return { group, update, dispose() { kit.dispose(); group.removeFromParent(); group.clear(); } };
}
