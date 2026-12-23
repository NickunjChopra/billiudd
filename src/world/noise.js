// Seeded 2D simplex noise and integer hashing. Pure.
export function hash(ix, iz, salt = 0) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const smooth = (a, b, v) => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

export function createNoise(seed) {
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(hash(i, 17, seed) * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const gx = [1, -1, 1, -1, 1, -1, 0, 0], gz = [1, 1, -1, -1, 0, 0, 1, -1];
  const F = 0.5 * (Math.sqrt(3) - 1), G = (3 - Math.sqrt(3)) / 6;
  function corner(x, z, i, j) {
    let t = 0.5 - x * x - z * z;
    if (t <= 0) return 0;
    const g = perm[i + perm[j]] & 7;
    t *= t;
    return t * t * (gx[g] * x + gz[g] * z);
  }
  // about -1..1
  return function noise(x, z) {
    const s = (x + z) * F, i = Math.floor(x + s), j = Math.floor(z + s), t = (i + j) * G;
    const x0 = x - i + t, z0 = z - j + t, i1 = x0 > z0 ? 1 : 0, j1 = 1 - i1;
    const a = i & 255, b = j & 255;
    return 70 * (corner(x0, z0, a, b) + corner(x0 - i1 + G, z0 - j1 + G, a + i1, b + j1) +
      corner(x0 - 1 + 2 * G, z0 - 1 + 2 * G, a + 1, b + 1));
  };
}
