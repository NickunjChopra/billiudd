// Speed lines, tail trail, particles (sparkles, puffs, splashes, wake) and the blob shadow.
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MAXP = 320, LINES = 72, TRAIL = 14, STEP = 0.75;
const PUFFS = {
  meadow: [0x9ed36a, 0xffe14d], lakes: [0xbfe6a0, 0xffb3d1], autumn: [0xf2792b, 0xd9452f],
  desert: [0xf0c98a, 0xdca266], snow: [0xffffff, 0xdcebff],
};
const RAINBOW = [0xffffff, 0xff7a93, 0xffb25c, 0xffec70, 0x86ec9c, 0x74d0ff, 0xc9a4ff, 0xffffff];
const SPARK = [0xfff6b0, 0xff8fc4, 0xffffff, 0x9fe8ff];

export function createEffects(scene) {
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
    const n = big ? 44 : 10;
    for (let i = 0; i < n; i++) {
      spawn(at, big ? 3 : 0.8, fwd.x * speed * 0.75, fwd.y * speed * 0.75, fwd.z * speed * 0.75, big ? 24 : 9,
        big ? 0.9 : 0.5, big ? 0.38 : 0.3, golden ? (i % 2 ? 0xffd21f : 0xfff3a0) : SPARK[i % SPARK.length], 6, 1.2);
    }
  }

  // Speed lines, laid out in camera space so they stay at the edges of any screen shape.
  const lineGeo = new THREE.BoxGeometry(1, 1, 1);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const lines = new THREE.InstancedMesh(lineGeo, lineMat, LINES);
  lines.frustumCulled = false;
  lines.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(lines);
  const streaks = Array.from({ length: LINES }, (_, i) => ({ a: (i / LINES) * Math.PI * 2 * 7.3, f: 0.66 + Math.random() * 0.42, d: Math.random() * 24 + 4, w: 0.6 + Math.random() * 0.9 }));
  const dummy = new THREE.Object3D();

  // Trail: a waving rainbow ribbon with glitter that stays where it was laid
  const tPos = new Float32Array(TRAIL * 6), tInfo = new Float32Array(TRAIL * 6), tIdx = [];
  for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', attr(tPos, 3));
  tGeo.setAttribute('info', attr(tInfo, 3)); // across 0..1, metres along the path, fade
  tGeo.setIndex(tIdx);
  const tMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, glow: { value: 0 } },
    vertexShader: 'attribute vec3 info; varying vec3 vI; void main(){ vI = info; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // colours are written as screen colours
    fragmentShader: `precision highp float; uniform float time, glow; varying vec3 vI;
      float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      vec3 band(float i){
        return i < 0.5 ? vec3(1.0, 0.33, 0.45) : i < 1.5 ? vec3(1.0, 0.62, 0.25) : i < 2.5 ? vec3(1.0, 0.90, 0.32)
          : i < 3.5 ? vec3(0.40, 0.88, 0.50) : i < 4.5 ? vec3(0.32, 0.76, 1.0) : vec3(0.72, 0.52, 1.0); }
      void main(){
        float x = clamp(vI.x, 0.0, 0.9999) * 6.0, i = floor(x);
        vec3 col = mix(band(i), band(min(i + 1.0, 5.0)), smoothstep(0.8, 1.0, fract(x)));
        // a sheen running down the ribbon
        col += 0.16 * sin(vI.y * 1.6 + time * 9.0);
        // glitter: tiny round flakes, each twinkling at its own pace
        vec2 g = vec2(vI.x * 9.0, vI.y * 7.0), cell = floor(g);
        float h = hash(cell);
        float flake = smoothstep(0.5, 0.15, length(fract(g) - 0.5));
        float twinkle = pow(0.5 + 0.5 * sin(time * (6.0 + 9.0 * h) + h * 40.0), 6.0);
        float spark = flake * twinkle * step(0.45, h);
        col = mix(col, vec3(1.0), spark * 0.95);
        float side = smoothstep(0.0, 0.07, vI.x) * smoothstep(1.0, 0.93, vI.x);
        gl_FragColor = vec4(col, vI.z * side * min(1.0, 0.72 + 0.28 * glow + spark));
      }`,
  });
  const trail = new THREE.Mesh(tGeo, tMat);
  trail.frustumCulled = false;
  scene.add(trail);
  const history = Array.from({ length: TRAIL }, () => new THREE.Vector3());
  const head = new THREE.Vector3();
  let laid = 0, clock = 0, glitterAcc = 0;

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
    const strength = flying ? clamp((s.speed - 72) / 60, 0, 1) + s.skim01 * 0.5 + s.boost * 0.5 : 0;
    lineMat.opacity += (Math.min(0.95, strength * 0.95) - lineMat.opacity) * (1 - Math.exp(-dt * 4));
    lines.visible = flying && lineMat.opacity > 0.01;
    if (lines.visible) {
      lines.position.copy(camera.position);
      lines.quaternion.copy(camera.quaternion);
      const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect;
      const thick = 0.03 + 0.045 * speed01, long = 1.2 + 6.5 * speed01;
      for (let i = 0; i < LINES; i++) {
        const l = streaks[i];
        l.d -= s.speed * 0.6 * dt;
        // wrap only once the far end has left the screen
        if (l.d + long / 2 < 6) l.d += 24;
        const x = Math.cos(l.a) * l.f * th, y = Math.sin(l.a) * l.f * tv;
        // Fixed offset at a mid depth, so each streak travels straight past the lens.
        dummy.position.set(x * 14, y * 14, -l.d);
        dummy.scale.set(thick * l.w, thick * l.w, long);
        dummy.updateMatrix();
        lines.setMatrixAt(i, dummy.matrix);
      }
      lines.instanceMatrix.needsUpdate = true;
    }

    // Trail: points are laid a fixed distance apart, so the ribbon is equally long at any speed or frame rate.
    clock = (clock + dt) % 600;
    // starts a little way behind the cat
    head.copy(pos).addScaledVector(fwd, -2.9);
    let gap = head.distanceTo(history[1]);
    if (gap > 60) { for (const h of history) h.copy(head); gap = 0; }
    for (; gap > STEP; gap -= STEP) {
      tmp.copy(history[1]).lerp(head, STEP / gap);
      for (let i = TRAIL - 1; i > 1; i--) history[i].copy(history[i - 1]);
      history[1].copy(tmp);
      laid = (laid + STEP) % 4096;
    }
    history[0].copy(head);
    trail.position.copy(pos);
    right.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
    tMat.uniforms.time.value = clock;
    tMat.uniforms.glow.value = s.boost;
    const wide = 0.34 + 0.1 * speed01 + 0.1 * s.boost;
    for (let i = 0; i < TRAIL; i++) {
      const u = i ? Math.min(1, ((i - 1) * STEP + gap) / ((TRAIL - 2) * STEP)) : 0;
      const w = wide * (1 - 0.45 * u) * Math.min(1, 0.45 + u * 6);
      const wave = Math.sin(clock * 11 - u * 9) * 0.2 * u;
      for (let side = 0; side < 2; side++) {
        const j = (i * 2 + side) * 3, m = side ? w : -w;
        tPos[j] = history[i].x - pos.x + right.x * m;
        tPos[j + 1] = history[i].y - pos.y + wave + m * s.bank * 0.5;
        tPos[j + 2] = history[i].z - pos.z + right.z * m;
        tInfo[j] = side; tInfo[j + 1] = i ? laid - (i - 1) * STEP : laid + gap; tInfo[j + 2] = flying ? (1 - u) ** 1.3 * Math.min(1, u * 9) : 0;
      }
    }
    tGeo.attributes.position.needsUpdate = true;
    tGeo.attributes.info.needsUpdate = true;

    // Loose glitter drifting off the ribbon
    if (flying) {
      glitterAcc += dt * (16 + 30 * speed01 + 30 * s.boost);
      for (; glitterAcc >= 1; glitterAcc--) {
        spawn(history[1 + Math.floor(Math.random() * 4)], 0.4, fwd.x * s.speed * 0.86, fwd.y * s.speed * 0.86 + 0.6, fwd.z * s.speed * 0.86, 1.6, 0.55, 0.15, RAINBOW[Math.floor(Math.random() * RAINBOW.length)], 2, 0.2);
      }
    }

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
