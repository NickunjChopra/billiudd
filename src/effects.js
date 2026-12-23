// Speed lines, tail trail, particles (sparkles, puffs, splashes, wake) and the blob shadow.
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MAXP = 320, LINES = 46, TRAIL = 9;
const PUFFS = {
  meadow: [0x9ed36a, 0xffe14d], lakes: [0xbfe6a0, 0xffb3d1], autumn: [0xf2792b, 0xd9452f],
  desert: [0xf0c98a, 0xdca266], snow: [0xffffff, 0xdcebff],
};
const SPARK = [0xfff6b0, 0xff8fc4, 0xffffff, 0x9fe8ff];

export function createEffects(scene) {
  const color = new THREE.Color();
  const tmp = new THREE.Vector3(), nrm = new THREE.Vector3(), right = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 0, 1);

  // Particles
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pInfo = new Float32Array(MAXP * 2);
  const geo = new THREE.BufferGeometry();
  const attr = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr(pPos, 3));
  geo.setAttribute('color', attr(pCol, 3));
  geo.setAttribute('info', attr(pInfo, 2));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, vertexColors: true,
    uniforms: { scale: { value: 600 } },
    vertexShader: `attribute vec2 info; uniform float scale; varying vec3 vC; varying float vA;
      void main(){ vC=color; vA=info.y; vec4 mv=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mv; gl_PointSize=min(info.x*scale/max(1.,-mv.z), 64.); }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard;
      gl_FragColor=vec4(vC, vA*smoothstep(.5,.28,d));
      #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = Array.from({ length: MAXP }, () => ({ life: 0, max: 1, size: 1, g: 0, drag: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), c: new THREE.Color() }));
  let pi = 0;

  function spawn(at, spread, vx, vy, vz, jitter, life, size, hex, gravity, drag) {
    const q = parts[pi++ % MAXP];
    const j = () => (Math.random() - 0.5) * 2;
    q.p.set(at.x + j() * spread, at.y + j() * spread * 0.4, at.z + j() * spread);
    q.v.set(vx + j() * jitter, vy + j() * jitter, vz + j() * jitter);
    q.life = q.max = life * (0.7 + Math.random() * 0.6);
    q.size = size * (0.7 + Math.random() * 0.6);
    q.g = gravity; q.drag = drag;
    q.c.setHex(hex);
  }

  function burst(at, fwd, speed, golden, big) {
    const n = big ? 34 : 10;
    for (let i = 0; i < n; i++) {
      spawn(at, big ? 3 : 0.8, fwd.x * speed * 0.75, fwd.y * speed * 0.75, fwd.z * speed * 0.75, big ? 24 : 9,
        big ? 0.9 : 0.5, big ? 0.9 : 0.55, golden ? (i % 2 ? 0xffd21f : 0xfff3a0) : SPARK[i % SPARK.length], 6, 1.2);
    }
  }

  // Speed lines, laid out in camera space so they stay at the edges of any screen shape.
  const lineGeo = new THREE.BoxGeometry(1, 1, 1);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const lines = new THREE.InstancedMesh(lineGeo, lineMat, LINES);
  lines.frustumCulled = false;
  lines.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(lines);
  const streaks = Array.from({ length: LINES }, (_, i) => ({ a: (i / LINES) * Math.PI * 2 * 7.3, f: 0.66 + Math.random() * 0.42, d: Math.random() * 30 + 4 }));
  const dummy = new THREE.Object3D();

  // Trail ribbon
  const tPos = new Float32Array(TRAIL * 6), tCol = new Float32Array(TRAIL * 8), tIdx = [];
  for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', attr(tPos, 3));
  tGeo.setAttribute('color', attr(tCol, 4));
  tGeo.setIndex(tIdx);
  const trail = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  trail.frustumCulled = false;
  scene.add(trail);
  const history = Array.from({ length: TRAIL }, () => new THREE.Vector3());
  const head = new THREE.Vector3();

  // Blob shadow
  const sGeo = new THREE.CircleGeometry(1, 20);
  const sCol = new Float32Array(sGeo.attributes.position.count * 4);
  for (let i = 0; i < sGeo.attributes.position.count; i++) sCol.set([0, 0, 0, i === 0 ? 1 : 0], i * 4);
  sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 4));
  const sMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const shadow = new THREE.Mesh(sGeo, sMat);
  scene.add(shadow);

  let puffAcc = 0, wakeAcc = 0;

  function reset(pos) {
    for (const q of parts) q.life = 0;
    for (const h of history) h.copy(pos);
    pInfo.fill(0);
    geo.attributes.info.needsUpdate = true;
  }

  function setVisible(v) { trail.visible = lines.visible = v; }

  // flying: false while the cat only hovers (menu / summary)
  function update(dt, flight, camera, world, flying, viewHeight) {
    const s = flight.state, pos = s.pos, fwd = s.fwd;
    const speed01 = clamp((s.speed - 38) / 132, 0, 1);
    const clear = pos.y - world.surfaceAt(pos.x, pos.z);

    if (flying && clear < 10) {
      const close = 1 - clear / 10;
      if (s.overWater) {
        wakeAcc += dt * 90 * close;
        for (; wakeAcc >= 1; wakeAcc--) {
          const side = Math.random() < 0.5 ? -1 : 1;
          tmp.set(pos.x - fwd.x * 2, 0.3, pos.z - fwd.z * 2);
          right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).multiplyScalar(side);
          spawn(tmp, 0.8, right.x * 9 + fwd.x * s.speed * 0.35, 5 + close * 6, right.z * 9 + fwd.z * s.speed * 0.35, 2.5, 0.8, 1.3, side > 0 ? 0xffffff : 0xcdefff, 18, 1);
        }
      } else {
        puffAcc += dt * 40 * close;
        const cols = PUFFS[world.biomeAt(pos.x, pos.z).id] ?? PUFFS.meadow;
        for (; puffAcc >= 1; puffAcc--) {
          tmp.set(pos.x - fwd.x * 1.5, pos.y - clear + 0.6, pos.z - fwd.z * 1.5);
          spawn(tmp, 2.4, fwd.x * s.speed * 0.3, 4, fwd.z * s.speed * 0.3, 4, 0.8, 1.0, cols[Math.random() < 0.5 ? 0 : 1], 7, 1.5);
        }
      }
    }

    points.position.set(Math.round(pos.x), 0, Math.round(pos.z));
    for (let i = 0; i < MAXP; i++) {
      const q = parts[i];
      if (q.life <= 0) { pInfo[i * 2 + 1] = 0; pInfo[i * 2] = 0; continue; }
      q.life -= dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt));
      q.v.y -= q.g * dt;
      q.p.addScaledVector(q.v, dt);
      pPos[i * 3] = q.p.x - points.position.x;
      pPos[i * 3 + 1] = q.p.y;
      pPos[i * 3 + 2] = q.p.z - points.position.z;
      q.c.toArray(pCol, i * 3);
      pInfo[i * 2] = q.size;
      pInfo[i * 2 + 1] = clamp((q.life / q.max) * 1.6, 0, 1);
    }
    for (const k in geo.attributes) geo.attributes[k].needsUpdate = true;
    pMat.uniforms.scale.value = viewHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));

    // Speed lines
    const strength = flying ? clamp((s.speed - 78) / 70, 0, 1) + s.skim01 * 0.45 + s.boost * 0.4 : 0;
    lineMat.opacity += (Math.min(0.5, strength * 0.5) - lineMat.opacity) * (1 - Math.exp(-dt * 4));
    lines.visible = flying && lineMat.opacity > 0.01;
    if (lines.visible) {
      lines.position.copy(camera.position);
      lines.quaternion.copy(camera.quaternion);
      const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect;
      for (let i = 0; i < LINES; i++) {
        const l = streaks[i];
        l.d -= s.speed * 0.45 * dt;
        if (l.d < 4) l.d += 30;
        const x = Math.cos(l.a) * l.f * th, y = Math.sin(l.a) * l.f * tv;
        // Fixed offset at a mid depth, so each streak travels straight past the lens.
        dummy.position.set(x * 14, y * 14, -l.d);
        dummy.scale.set(0.025, 0.025, 0.8 + speed01 * 3.5);
        dummy.updateMatrix();
        lines.setMatrixAt(i, dummy.matrix);
      }
      lines.instanceMatrix.needsUpdate = true;
    }

    // Trail: a short ribbon behind the tail.
    head.copy(pos).addScaledVector(fwd, -1.5);
    if (head.distanceTo(history[1]) > 1) {
      for (let i = TRAIL - 1; i > 0; i--) history[i].copy(history[i - 1]);
    }
    history[0].copy(head);
    trail.position.copy(pos);
    right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    const alpha = flying ? 0.2 + speed01 * 0.25 + s.boost * 0.3 : 0;
    color.setHex(s.boost > 0.05 ? 0xffe27a : 0xffffff);
    for (let i = 0; i < TRAIL; i++) {
      const k = 1 - i / (TRAIL - 1);
      const w = 0.13 * k;
      for (let side = 0; side < 2; side++) {
        const j = i * 2 + side, m = side ? w : -w;
        tPos[j * 3] = history[i].x - pos.x + right.x * m;
        tPos[j * 3 + 1] = history[i].y - pos.y;
        tPos[j * 3 + 2] = history[i].z - pos.z + right.z * m;
        tCol[j * 4] = color.r; tCol[j * 4 + 1] = color.g; tCol[j * 4 + 2] = color.b;
        tCol[j * 4 + 3] = alpha * k * k;
      }
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.color.needsUpdate = true;

    // Shadow
    world.normalAt(pos.x, pos.z, nrm);
    const fade = clamp(1 - clear / 90, 0, 1);
    shadow.visible = fade > 0;
    shadow.position.set(pos.x, pos.y - clear + 0.12, pos.z);
    shadow.quaternion.setFromUnitVectors(UP, nrm);
    shadow.scale.setScalar(1.9 + clear * 0.025);
    sMat.opacity = 0.55 * fade;
  }

  return { update, burst, reset, setVisible };
}
