// One water plane following the focus: fresnel sky tint, ripples, sun glitter.
import * as THREE from 'three';

export const WRAP = 512; // ripple pattern period, metres

export function createWater(scene, sky) {
  const s = sky.uniforms;
  const uniforms = {
    uTop: s.uTop, uMid: s.uMid, uFog: s.uFog, uSunCol: s.uSunCol, uWater: s.uWater, uLight: s.uLight, uStars: s.uStars,
    uOffset: { value: new THREE.Vector2() }, uTime: { value: 0 }, uNear: { value: 300 }, uFar: { value: 1250 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform vec2 uOffset; varying vec2 vP; varying vec3 vView; varying float vDepth;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = position.xz + uOffset;
  vView = w.xyz - cameraPosition;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform vec3 uTop, uMid, uFog, uSunCol, uWater, uLight; uniform float uTime, uStars, uNear, uFar;
varying vec2 vP; varying vec3 vView; varying float vDepth;
#define K (6.2831853 / ${WRAP}.0)
vec2 wave(vec2 p, vec2 f, float speed){ return f * cos(dot(p, f) * K + uTime * speed) * K; }
float hs(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main(){
  float dist = length(vView);
  vec3 v = vView / dist;
  float calm = 1.0 - smoothstep(150.0, 800.0, dist);
  vec2 g = wave(vP, vec2(23.0, 11.0), 1.3) + wave(vP, vec2(-9.0, 29.0), 1.7) + wave(vP, vec2(37.0, -31.0), 2.3) * 0.6
    + wave(vP, vec2(61.0, 47.0), 3.1) * 0.35 * calm;
  vec3 n = normalize(vec3(-g.x * 0.14 * (0.35 + 0.65 * calm), 1.0, -g.y * 0.14 * (0.35 + 0.65 * calm)));
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  vec3 skyCol = mix(uFog, uMid, smoothstep(0.02, 0.3, r.y));
  skyCol = mix(skyCol, uTop, smoothstep(0.25, 0.8, r.y));
  float fres = 0.12 + 0.85 * pow(1.0 - max(-v.y, 0.0), 4.0);
  vec3 col = mix(uWater, skyCol, fres);
  col *= 1.0 + 0.09 * smoothstep(0.1, 0.5, g.x * 8.0 + g.y * 5.0) * calm;
  float s = max(dot(r, uLight), 0.0);
  vec2 q = vP * 0.5 + g * 3.0, cell = floor(q);
  float h = hs(mod(cell, 256.0));
  vec2 centre = 0.3 + 0.4 * vec2(h, fract(h * 17.0));
  float dot_ = 1.0 - smoothstep(0.08, 0.3, length((q - cell - centre) * vec2(0.6, 1.4)));
  float tw = step(0.6, fract(h * 7.0)) * dot_ * (0.5 + 0.5 * sin(uTime * 5.0 + h * 40.0));
  float glit = pow(s, 220.0) * 1.3 + pow(s, 30.0) * tw * 2.2 * calm + pow(s, 8.0) * 0.12;
  col += uSunCol * glit * (1.0 - uStars * 0.45);
  float fog = smoothstep(uNear, uFar, vDepth);
  float alpha = mix(0.72, 1.0, max(fres, smoothstep(250.0, 700.0, dist)));
  col = mix(col, uFog, fog);
  gl_FragColor = vec4(col, max(alpha, fog));
  #include <colorspace_fragment>
}`,
  });
  const geo = new THREE.PlaneGeometry(1, 1, 8, 8).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let size = 0;
  return {
    update(dt, focus, view) {
      if (size !== view * 2.6) {
        const k = view * 2.6 / (size || 1);
        geo.scale(k, 1, k);
        size = view * 2.6;
      }
      mesh.position.set(focus.x, 0, focus.z);
      uniforms.uOffset.value.set(focus.x - Math.floor(focus.x / WRAP) * WRAP, focus.z - Math.floor(focus.z / WRAP) * WRAP);
      uniforms.uTime.value = (uniforms.uTime.value + dt) % (Math.PI * 200); // whole periods for every speed
      uniforms.uNear.value = sky.fog.near;
      uniforms.uFar.value = sky.fog.far;
    },
  };
}
