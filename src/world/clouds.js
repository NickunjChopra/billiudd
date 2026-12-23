// Puffy toon clouds: instanced squashed spheres in clusters on a grid that wraps around the focus.
import * as THREE from 'three';
import { hash } from './noise.js';

const CELL = 430, PUFFS = 7, MAX = 700;

export function createClouds(scene, sky, seed) {
  const s = sky.uniforms;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uCloudLit: s.uCloudLit, uCloudShade: s.uCloudShade, uFog: s.uFog, uLight: s.uLight,
      uNear: { value: 300 }, uFar: { value: 1250 },
    },
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec3 vView; varying float vDepth;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  // flat bottoms
  float base = (m * vec4(0.0, -0.35, 0.0, 1.0)).y;
  w.y = max(w.y, base + (w.y - base) * 0.25);
  vN = normalize(mat3(m) * (position / vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz))));
  vW = position;
  vView = cameraPosition - w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform vec3 uCloudLit, uCloudShade, uFog, uLight; uniform float uNear, uFar;
varying vec3 vN; varying vec3 vW; varying vec3 vView; varying float vDepth;
void main(){
  // screen-door fade so flying into a puff is soft
  float fade = smoothstep(6.0, 45.0, length(vView));
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (dither > fade) discard;
  vec3 n = normalize(vN);
  float light = smoothstep(-0.55, 0.75, dot(n, normalize(uLight + vec3(0.0, 0.9, 0.0))));
  vec3 col = mix(uCloudShade, uCloudLit, light);
  float rim = 1.0 - abs(dot(n, normalize(vView)));
  col = mix(col, mix(uFog, uCloudLit, 0.45), rim * rim * 0.7);
  col = mix(col, uFog, smoothstep(uNear * 1.6, uFar * 1.12, vDepth));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const mesh = new THREE.InstancedMesh(geo, material, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  // world-space puffs for the whiteout test: x, y, z, rx, ry
  const puffs = new Float64Array(MAX * 5);
  const dummy = new THREE.Object3D();
  let lastI = null, lastJ = null, lastView = 0;

  function layout(i, j, view) {
    const r = Math.ceil(view / CELL);
    mesh.position.set(i * CELL, 0, j * CELL);
    let count = 0;
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) {
      if (hash(a, b, seed + 700) > 0.55 || (a - i) ** 2 + (b - j) ** 2 > (r + 0.3) ** 2) continue;
      const cx = (a + hash(a, b, seed + 701)) * CELL, cz = (b + hash(a, b, seed + 702)) * CELL;
      const cy = 165 + hash(a, b, seed + 703) * 175;
      const size = 20 + hash(a, b, seed + 704) * 20, yaw = hash(a, b, seed + 705) * 6.28;
      for (let k = 0; k < PUFFS && count < MAX; k++) {
        const t = (k / (PUFFS - 1)) * 2 - 1, mid = 1 - t * t * 0.6;
        const along = t * size * 2.1, side = (hash(a * 7 + k, b, seed + 706) - 0.5) * size * 1.4;
        const x = cx + Math.cos(yaw) * along - Math.sin(yaw) * side, z = cz + Math.sin(yaw) * along + Math.cos(yaw) * side;
        const rad = size * mid * (0.7 + 0.5 * hash(a, b * 7 + k, seed + 707));
        const y = cy + rad * 0.2;
        dummy.position.set(x - mesh.position.x, y, z - mesh.position.z);
        dummy.scale.set(rad * 1.15, rad * 0.75, rad);
        dummy.rotation.y = k;
        dummy.updateMatrix();
        mesh.setMatrixAt(count, dummy.matrix);
        puffs.set([x, y, z, rad * 1.1, rad * 0.72], count * 5);
        count++;
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }

  return {
    update(focus, view, camera) {
      const i = Math.floor(focus.x / CELL), j = Math.floor(focus.z / CELL);
      if (i !== lastI || j !== lastJ || view !== lastView) {
        lastI = i; lastJ = j; lastView = view;
        layout(i, j, view);
      }
      material.uniforms.uNear.value = sky.fog.near;
      material.uniforms.uFar.value = sky.fog.far;
      let inside = 0;
      const p = camera.position;
      for (let k = 0; k < mesh.count * 5; k += 5) {
        const dx = (p.x - puffs[k]) / puffs[k + 3], dy = (p.y - puffs[k + 1]) / puffs[k + 4], dz = (p.z - puffs[k + 2]) / puffs[k + 3];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < 1.5) inside = Math.max(inside, Math.min(1, (1.5 - d) / 0.9));
      }
      return inside;
    },
    // nearest puff, for tests
    first: (k = 0) => ({ x: puffs[k * 5], y: puffs[k * 5 + 1], z: puffs[k * 5 + 2], count: mesh.count }),
  };
}
