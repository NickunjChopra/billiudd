// Procedural geometry for the cats. Every geometry carries an `ow` (outline width) attribute.
import * as THREE from 'three';

export const OUTLINE = 0.028;

const n3 = new THREE.Vector3();

// Smooth normals that also weld across UV seams and duplicated colour-edge rows.
export function smoothNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    keys.push(k);
    let s = sum.get(k);
    if (!s) sum.set(k, (s = new THREE.Vector3()));
    s.add(n3.fromBufferAttribute(n, i));
  }
  for (let i = 0; i < p.count; i++) {
    n3.copy(sum.get(keys[i])).normalize();
    n.setXYZ(i, n3.x, n3.y, n3.z);
  }
  return g;
}

export function withOutline(g, w = OUTLINE) {
  g.setAttribute('ow', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(w), 1));
  return g;
}

export function paintFlat(g, color) {
  const c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Unit sphere deformed by shape(dir, out). Keeps sphere UVs so textures can be painted by direction.
export function blob(wSeg, hSeg, shape) {
  const g = new THREE.SphereGeometry(1, wSeg, hSeg);
  const p = g.attributes.position, d = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    shape(d.fromBufferAttribute(p, i).normalize(), o);
    p.setXYZ(i, o.x, o.y, o.z);
  }
  return withOutline(smoothNormals(g));
}

export function ellipsoid(rx, ry, rz, color, w = 14, h = 10) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  g.deleteAttribute('uv');
  return paintFlat(withOutline(smoothNormals(g)), color);
}

// Rings stacked from top to bottom: {y, rx, rz, z, c}. Repeat a y with a new colour for a crisp edge.
export function rings(rows, seg) {
  const pos = [], col = [], idx = [], c = new THREE.Color(), n = seg + 1;
  for (const r of rows) {
    c.set(r.c);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r.rx, r.y, Math.sin(a) * r.rz + (r.z || 0));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * n + j;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return withOutline(smoothNormals(g));
}

// Merge geometries holding position/normal/color/ow; disposes the inputs.
export function merge(list) {
  const out = new THREE.BufferGeometry(), idx = [];
  for (const name of ['position', 'normal', 'color', 'ow']) {
    const size = list[0].attributes[name].itemSize;
    const a = new Float32Array(list.reduce((s, g) => s + g.attributes[name].count * size, 0));
    let o = 0;
    for (const g of list) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  let base = 0;
  for (const g of list) {
    for (const i of g.index.array) idx.push(i + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  out.setIndex(idx);
  return out;
}

// Flat cloth (cape, scarf ends) with a painted dark hem instead of an outline pass.
export function cloth(cols, len, color, edge) {
  // cols: cross positions in -1..1 ; repeated values mark the hem boundary.
  const nu = cols.length, nv = len + 3, pos = new Float32Array(nu * nv * 3), col = new Float32Array(nu * nv * 3), idx = [];
  const main = new THREE.Color(color), hem = new THREE.Color(edge);
  const vs = [];
  for (let i = 0; i <= len; i++) vs.push((i / len) * 0.95);
  vs.push(0.95, 1);
  for (let i = 0; i < nv; i++) {
    for (let j = 0; j < nu; j++) {
      const rim = i > len + 0 || j < 2 || j >= nu - 2;
      (rim ? hem : main).toArray(col, (i * nu + j) * 3);
    }
  }
  for (let i = 0; i < nv - 1; i++) {
    for (let j = 0; j < nu - 1; j++) {
      const a = i * nu + j;
      idx.push(a, a + nu, a + 1, a + 1, a + nu, a + nu + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  // shape(u, v, out): u across -1..1, v along 0..1
  const o = new THREE.Vector3();
  g.userData.update = (shape) => {
    for (let i = 0; i < nv; i++) {
      for (let j = 0; j < nu; j++) {
        shape(cols[j], vs[i], o);
        o.toArray(pos, (i * nu + j) * 3);
      }
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  };
  return g;
}

// Tail: a tube rebuilt every frame from a chain of direction angles.
export function tailTube(segs, sides, colorAt, radiusAt) {
  const n = sides + 1, count = (segs + 1) * n;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= segs; i++) {
    c.set(colorAt(1 - (1 - i / segs) ** 1.5));
    for (let j = 0; j <= sides; j++) c.toArray(col, (i * n + j) * 3);
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * n + j;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  withOutline(g);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  const p = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), d = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const at = (i) => 1 - (1 - i / segs) ** 1.5; // rings bunch up towards the tip
  // chain(s, out) gives the unit direction at fraction s
  g.userData.update = (base, length, chain) => {
    p.copy(base);
    for (let i = 0; i <= segs; i++) {
      const s = at(i), r = radiusAt(s);
      chain(s, T);
      if (i) p.addScaledVector(T, length * (s - at(i - 1)));
      S.crossVectors(T, up).normalize();
      U.crossVectors(S, T);
      // rounded tip: tilt normals towards the tangent where the radius closes
      const h = 0.004, slope = (radiusAt(s - h) - radiusAt(s + h)) / (2 * h * length);
      const tilt = i === segs ? 1 : slope / Math.sqrt(1 + slope * slope);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, k = (i * n + j) * 3;
        d.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a));
        pos[k] = p.x + d.x * r; pos[k + 1] = p.y + d.y * r; pos[k + 2] = p.z + d.z * r;
        d.multiplyScalar(Math.sqrt(1 - tilt * tilt)).addScaledVector(T, tilt).normalize();
        nor[k] = d.x; nor[k + 1] = d.y; nor[k + 2] = d.z;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  };
  return g;
}

// Flat glowing disc facing -Z: white core, cyan ring, segmented rim. For unlit materials.
export function glowDisc(R, segments = 6) {
  const pos = [], col = [], c = new THREE.Color(), steps = segments * 4;
  const band = (r0, r1, colorAt) => {
    for (let j = 0; j < steps; j++) {
      const a = (j / steps) * Math.PI * 2, b = ((j + 1) / steps) * Math.PI * 2;
      c.set(colorAt(j));
      for (const [r, t] of [[r0, a], [r1, b], [r1, a], [r0, a], [r0, b], [r1, b]]) {
        pos.push(Math.cos(t) * r * R, Math.sin(t) * r * R, 0);
        col.push(c.r, c.g, c.b);
      }
    }
  };
  band(0, 0.46, () => 0xffffff);
  band(0.46, 0.6, () => 0x36c6ee);
  band(0.6, 0.94, (j) => (j % 4 === 0 ? 0x1f6f92 : 0xbff4ff));
  band(0.94, 1.04, () => 0x36c6ee);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// Jet flame of unit length along -Y with vertex alpha: orange sheath, then a white-cyan core drawn over it.
export function flameGeometry(R, seg = 12) {
  const pos = [], col = [], idx = [], c = new THREE.Color();
  const cone = (rows) => { // rows: [y, radius, colour, alpha]
    const base = pos.length / 3;
    for (const [y, r, color, a] of rows) {
      c.set(color);
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * Math.PI * 2;
        pos.push(Math.cos(t) * r * R, -y, Math.sin(t) * r * R);
        col.push(c.r, c.g, c.b, a);
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const q = base + i * (seg + 1) + j;
        idx.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1);
      }
    }
  };
  cone([[0, 0.75, 0xffd34d, 0.95], [0.22, 1.05, 0xff9a1f, 0.85], [0.65, 0.6, 0xff6a14, 0.55], [1, 0.02, 0xff4a10, 0]]);
  cone([[0, 0.55, 0xffffff, 1], [0.2, 0.62, 0xd8fbff, 0.95], [0.66, 0.03, 0x6fdcff, 0.2]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}
