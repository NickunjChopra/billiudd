// Pure terrain: biome layout, height and vertex colour. No DOM, no scene.
import { Color } from 'three';
import { createNoise, hash, smooth } from './noise.js';

export const BIOMES = [
  Object.freeze({ id: 'meadow', name: 'Mustard Meadows' }),
  Object.freeze({ id: 'lakes', name: 'Lotus Lakes' }),
  Object.freeze({ id: 'autumn', name: 'Maple Woods' }),
  Object.freeze({ id: 'desert', name: 'Golden Canyon' }),
  Object.freeze({ id: 'snow', name: 'Snowy Peaks' }),
];
export const MEADOW = 0, LAKES = 1, AUTUMN = 2, DESERT = 3, SNOW = 4;
const CELL = 2400;

const C = (hex) => new Color(hex);
const PAL = {
  grassA: C('#8fcf5f'), grassB: C('#6dbb58'), grassC: C('#b4dc6a'), mustard: C('#f8d33a'), mustardB: C('#e9b824'),
  blossom: C('#f4a6bd'), soil: C('#c9a070'),
  sand: C('#f3ddaa'), shallow: C('#8fd8c0'), deep: C('#2f7f9a'), isle: C('#5cc27a'), isleB: C('#3fa873'),
  forestFloor: C('#c98a3e'), leafRed: C('#c4513a'), leafGold: C('#e5ab3c'), moss: C('#97a84c'), trail: C('#a86a45'),
  dune: C('#f2c46e'), duneB: C('#e8a75a'), rock: C('#c96f45'), rockTop: C('#dd9458'),
  snow: C('#ffffff'), snowShade: C('#d3e3ff'), ice: C('#a6c8f4'), stone: C('#8d93b8'), pineFloor: C('#b4d2cf'),
  foam: C('#f4fbef'), greyRock: C('#a89a8c'),
};

export function createTerrain(seed = 1) {
  const noise = createNoise(seed | 0);
  const n = (x, z, s, o) => noise(x / s + o, z / s - o * 1.7);
  // neighbour-distinct lattice colouring: (i + 2j) mod 5 differs for all 8 neighbours; 0 = meadow at origin
  const order = [MEADOW, LAKES, AUTUMN, DESERT, SNOW];
  if (hash(1, 2, seed) > 0.5) order.splice(1, 4, AUTUMN, SNOW, LAKES, DESERT);

  const W = new Float64Array(5);
  const cellBiome = (i, j) => order[(((i + 2 * j) % 5) + 5) % 5];

  function weights(x, z) {
    const u = (x + n(x, z, 1500, 3.1) * 380 + n(x, z, 420, 7.7) * 90) / CELL;
    const v = (z + n(x, z, 1500, 11.3) * 380 + n(x, z, 420, 5.2) * 90) / CELL;
    const i = Math.floor(u), j = Math.floor(v);
    const a = smooth(0.36, 0.64, u - i), b = smooth(0.36, 0.64, v - j);
    W[0] = W[1] = W[2] = W[3] = W[4] = 0;
    W[cellBiome(i, j)] += (1 - a) * (1 - b);
    W[cellBiome(i + 1, j)] += a * (1 - b);
    W[cellBiome(i, j + 1)] += (1 - a) * b;
    W[cellBiome(i + 1, j + 1)] += a * b;
    return W;
  }

  // 1 inside the clear opening runway towards -Z from the origin
  function opening(x, z) {
    if (z > 160 || z < -560 || x > 130 || x < -130) return 0;
    return (1 - smooth(45, 130, Math.abs(x))) * smooth(-560, -420, z) * (1 - smooth(60, 160, z));
  }

  const river = (x, z) => Math.abs(n(x, z, 900, 21.5) + 0.25 * n(x, z, 260, 2.2));

  function meadowH(x, z) {
    let h = 17 + n(x, z, 620, 1) * 14 + n(x, z, 1300, 4) * 9 + n(x, z, 170, 9) * 2.6;
    const o = opening(x, z);
    const r = 1 - smooth(0.02, 0.3, river(x, z));
    h += (-4 - h) * r * (1 - o);
    return h + (13 + n(x, z, 170, 9) * 1.5 - h) * o;
  }
  function lakesH(x, z) {
    const a = n(x, z, 430, 31) + 0.35 * n(x, z, 150, 8);
    const land = smooth(0.08, 0.78, a);
    const tall = smooth(0.35, 0.8, n(x, z, 700, 44)) * land;
    return -8 + land * 18 + tall * tall * 36 + n(x, z, 90, 3) * 1.2;
  }
  function autumnH(x, z) {
    const big = 1 - Math.abs(n(x, z, 760, 51));
    const mid = n(x, z, 330, 17);
    return 8 + big * big * 68 + mid * 17 + n(x, z, 120, 6) * 3;
  }
  function desertH(x, z) {
    const warp = n(x, z, 340, 61) * 2.4;
    const ridge = 1 - Math.abs(Math.sin((x * 0.8 + z * 0.6) / 52 + warp));
    const dunes = 7 + n(x, z, 700, 62) * 5 + ridge * ridge * 9 * (0.6 + 0.4 * n(x, z, 250, 63));
    const m = n(x, z, 520, 71) + 0.22 * n(x, z, 130, 72);
    const t1 = smooth(0.27, 0.36, m), t2 = smooth(0.52, 0.6, m), t3 = smooth(0.76, 0.83, m);
    const mesa = t1 * 38 + t2 * 30 + t3 * 22;
    return dunes * (1 - t1) + (9 + mesa) * t1;
  }
  function snowH(x, z) {
    const valley = smooth(0.02, 0.85, Math.abs(n(x, z, 1600, 81) + 0.2 * n(x, z, 560, 82)));
    const a = n(x, z, 900, 83), b = n(x, z, 400, 84);
    const r1 = 1.1 - Math.sqrt(a * a + 0.008), r2 = 1.1 - Math.sqrt(b * b + 0.014);
    const c = n(x, z, 200, 86);
    const peaks = r1 * r1 * 0.72 + r2 * r2 * r1 * 0.2 + (0.5 - Math.sqrt(c * c + 0.04)) * r1 * 0.09;
    return 9 + n(x, z, 300, 85) * 5 + valley * (24 + peaks * peaks * 188);
  }
  const HF = [meadowH, lakesH, autumnH, desertH, snowH];

  function height(x, z) {
    weights(x, z);
    const w0 = W[0], w1 = W[1], w2 = W[2], w3 = W[3], w4 = W[4];
    let h = 0;
    if (w0 > 0) h += w0 * meadowH(x, z);
    if (w1 > 0) h += w1 * lakesH(x, z);
    if (w2 > 0) h += w2 * autumnH(x, z);
    if (w3 > 0) h += w3 * desertH(x, z);
    if (w4 > 0) h += w4 * snowH(x, z);
    // steepen the shoreline so land and water never z-fight
    const a = Math.abs(h);
    if (a < 2) h = Math.sign(h) * Math.sqrt(a * 2);
    return h;
  }

  function biomeIndex(x, z) {
    weights(x, z);
    let best = 0;
    for (let i = 1; i < 5; i++) if (W[i] > W[best]) best = i;
    return best;
  }

  // meadow patchwork: returns 0 grass, 1 mustard, 2 blossom, 3 ploughed
  function fieldAt(x, z) {
    return fieldCell(x + n(x, z, 190, 91) * 22, z + n(x, z, 190, 92) * 22);
  }
  function fieldCell(wx, wz) {
    const u = wx / 118, v = wz / 90;
    const h = hash(Math.floor(u), Math.floor(v), seed + 5);
    const fu = u - Math.floor(u), fv = v - Math.floor(v);
    if (fu < 0.07 || fv < 0.09) return 0; // grassy lanes between fields
    return h < 0.3 ? 1 : h < 0.36 ? 2 : h < 0.4 ? 3 : 0;
  }

  const tmp = new Color(), acc = new Color(), field = new Color();
  // writes linear rgb into out[o..o+2]; slope = 1 - normal.y. returns strata weight (mesa walls)
  function color(x, z, h, slope, nz, out, o) {
    weights(x, z);
    const w0 = W[0], w1 = W[1], w2 = W[2], w3 = W[3], w4 = W[4];
    const big = n(x, z, 230, 101), small = n(x, z, 46, 102);
    let r = 0, g = 0, b = 0, strata = 0;
    const add = (c, w) => { r += c.r * w; g += c.g * w; b += c.b * w; };
    if (w0 > 0) {
      acc.copy(PAL.grassA).lerp(PAL.grassB, smooth(-0.3, 0.5, big)).lerp(PAL.grassC, smooth(0.15, 0.7, small) * 0.7);
      // four taps soften the field edges between vertices
      const wx = x + n(x, z, 190, 91) * 22, wz = z + n(x, z, 190, 92) * 22;
      let mu = 0, bl = 0, so = 0;
      for (let k = 0; k < 4; k++) {
        const f = fieldCell(wx + (k & 1 ? 2.6 : -2.6), wz + (k & 2 ? 2.6 : -2.6));
        if (f === 1) mu += 0.25; else if (f === 2) bl += 0.25; else if (f === 3) so += 0.25;
      }
      field.copy(PAL.mustard).lerp(PAL.mustardB, smooth(-0.2, 0.6, small));
      acc.lerp(field, mu).lerp(PAL.blossom, bl * 0.75).lerp(PAL.soil, so);
      acc.lerp(PAL.grassB, smooth(0.12, 0.35, slope));
      add(acc, w0);
    }
    if (w1 > 0) {
      acc.copy(PAL.isle).lerp(PAL.isleB, smooth(-0.3, 0.5, big + small * 0.4));
      acc.lerp(PAL.sand, 1 - smooth(2.2, 4.5, h));
      add(acc, w1);
    }
    if (w2 > 0) {
      acc.copy(PAL.forestFloor).lerp(PAL.leafRed, smooth(0.0, 0.5, n(x, z, 110, 103)));
      acc.lerp(PAL.leafGold, smooth(0.1, 0.6, n(x, z, 85, 104)));
      acc.lerp(PAL.moss, smooth(0.2, 0.7, big) * 0.8);
      acc.lerp(PAL.trail, smooth(0.2, 0.6, small) * 0.45);
      add(acc, w2);
    }
    if (w3 > 0) {
      acc.copy(PAL.dune).lerp(PAL.duneB, smooth(-0.4, 0.6, big + small * 0.5));
      acc.lerp(PAL.rockTop, smooth(30, 44, h));
      const wall = smooth(0.1, 0.3, slope);
      acc.lerp(PAL.rock, wall);
      strata = w3 * Math.max(wall, smooth(24, 34, h) * 0.3);
      add(acc, w3);
    }
    if (w4 > 0) {
      acc.copy(PAL.snow).lerp(PAL.snowShade, smooth(-0.1, 0.8, big * 0.6 + small * 0.5));
      // ice blue on faces turned away from +Z (baked storybook shadow)
      acc.lerp(PAL.ice, smooth(0.05, 0.45, -nz) * 0.8);
      // rock shows through in streaks on the steep faces
      acc.lerp(PAL.stone, smooth(0.25, 0.42, slope + small * 0.11 + n(x, z, 19, 105) * 0.05) *
        (1 - 0.9 * smooth(125, 165, h + small * 22 + big * 14))); // snow caps
      acc.lerp(PAL.pineFloor, (1 - smooth(14, 36, h + big * 14)) * 0.5);
      add(acc, w4);
    }
    tmp.setRGB(r, g, b);
    if (slope > 0.32 && w3 + w4 < 0.3) tmp.lerp(PAL.greyRock, smooth(0.32, 0.5, slope));
    if (h < 3.4) {
      if (h > 0) {
        tmp.lerp(PAL.sand, 1 - smooth(1.4, 3.4, h));
        tmp.lerp(PAL.foam, (1 - smooth(0.5, 1.3, h)) * 0.8);
      } else {
        tmp.copy(PAL.shallow).lerp(PAL.sand, 1 - smooth(0.3, 2.5, -h)).lerp(PAL.deep, smooth(2, 9, -h));
      }
    }
    const m = 1 + small * 0.045 + big * 0.03;
    out[o] = tmp.r * m; out[o + 1] = tmp.g * m; out[o + 2] = tmp.b * m;
    return strata;
  }

  return { noise, n, weights, height, color, biomeIndex, fieldAt, opening, seed: seed | 0 };
}
