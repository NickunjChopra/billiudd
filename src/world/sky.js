// Time of day: palette keyframes, lights, fog and the sky dome. Owns all lights.
import * as THREE from 'three';

export const DAY_SECONDS = 480;
// time, zenith, middle, horizon(=fog), sun tint, sun power, hemi sky, hemi ground, hemi power, cloud lit, cloud shade, water, stars
const KEYS = [
  [0.00, '#7d8fd0', '#e9a9c4', '#ffcdb4', '#ffc49a', 1.7, '#e4d8ff', '#c8a090', 2.15, '#ffe6da', '#c79ac0', '#5a8fb4', 0.1],
  [0.07, '#7fb0e8', '#cfc4ee', '#ffd9c2', '#ffd9ae', 1.9, '#d8dcff', '#b79a7a', 1.8, '#fff2e6', '#d3b4d4', '#48a0c0', 0],
  [0.18, '#58a6ea', '#95d0f4', '#d3ecf2', '#fff3da', 2.1, '#d4ebff', '#a5a071', 1.75, '#ffffff', '#c3d6f0', '#2fa3c4', 0],
  [0.48, '#58a6ea', '#95d0f4', '#d3ecf2', '#fff3da', 2.1, '#d4ebff', '#a5a071', 1.75, '#ffffff', '#c3d6f0', '#2fa3c4', 0],
  [0.58, '#6f86d0', '#e9a8b8', '#ffc58f', '#ffc27e', 2.2, '#f0d4ee', '#b8907c', 2.0, '#ffe0bc', '#cf8fa8', '#4a86b0', 0],
  [0.64, '#4f4f9c', '#c9709c', '#f7a07c', '#ff9c6c', 1.5, '#d4bcf0', '#907090', 2.1, '#ffc0a0', '#9a6498', '#44669c', 0.15],
  [0.72, '#172256', '#2f4284', '#5a6cab', '#aebfff', 1.15, '#8fa2ee', '#4b4a78', 1.95, '#8c9bd8', '#4c5796', '#27437c', 1],
  [0.92, '#172256', '#2f4284', '#5a6cab', '#aebfff', 1.15, '#8fa2ee', '#4b4a78', 1.95, '#8c9bd8', '#4c5796', '#27437c', 1],
  [1.00, '#7d8fd0', '#e9a9c4', '#ffcdb4', '#ffc49a', 1.7, '#e4d8ff', '#c8a090', 2.15, '#ffe6da', '#c79ac0', '#5a8fb4', 0.1],
].map((k) => k.map((v) => (typeof v === 'string' ? new THREE.Color(v) : v)));

export function createSky(scene) {
  const c = () => ({ value: new THREE.Color() });
  const u = {
    uTop: c(), uMid: c(), uFog: c(), uSunCol: c(), uStars: { value: 0 }, uTime: { value: 0 }, uWhite: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, 1, 0) },
    uCloudLit: c(), uCloudShade: c(), uWater: c(), uLight: { value: new THREE.Vector3(0, 1, 0) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, side: THREE.BackSide,
    vertexShader: `varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }`,
    fragmentShader: `uniform vec3 uTop, uMid, uFog, uSunCol, uSun, uMoon; uniform float uStars, uTime, uWhite; varying vec3 vDir;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(uFog, uMid, smoothstep(0.015, 0.22, y));
  col = mix(col, uTop, smoothstep(0.18, 0.75, y));
  float above = smoothstep(0.0, 0.07, y);
  float s = max(dot(d, uSun), 0.0);
  float day = 1.0 - uStars;
  col += uSunCol * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.35) * above * day;
  col = mix(col, mix(uSunCol, vec3(1.0, 0.98, 0.9), 0.7), smoothstep(0.99885, 0.9992, s) * smoothstep(0.0, 0.015, y));
  if (uStars > 0.01) {
    vec3 p = d * 70.0, cell = floor(p);
    float h = h3(cell);
    if (h > 0.94) {
      vec3 centre = cell + 0.3 + 0.4 * vec3(h3(cell + 3.0), h3(cell + 7.0), h3(cell + 11.0));
      float tw = 0.7 + 0.3 * sin(uTime * (1.0 + h * 3.0) + h * 90.0);
      col += vec3(1.0, 0.96, 0.86) * smoothstep(0.2, 0.03, length(p - centre)) * tw * uStars * smoothstep(0.03, 0.2, y);
    }
    float m = dot(d, uMoon);
    col += vec3(0.5, 0.6, 1.0) * pow(max(m, 0.0), 90.0) * 0.35 * uStars;
    float disc = smoothstep(0.9989, 0.9992, m);
    vec3 off = normalize(uMoon + vec3(0.02, 0.012, 0.0));
    float bite = smoothstep(0.9989, 0.9992, dot(d, off));
    col = mix(col, vec3(1.0, 0.95, 0.8), disc * (1.0 - bite * 0.75) * uStars);
  }
  col = mix(col, uFog, uWhite);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  const fog = new THREE.Fog(0xffffff, 300, 1250);
  scene.fog = fog;
  scene.add(dome, hemi, sun, sun.target);
  const sunDir = u.uLight.value;
  const horizon = new THREE.Color(), white = new THREE.Color();
  let phase = 'Sunrise';

  const mix = (out, a, b, i, t) => out.copy(a[i]).lerp(b[i], t);

  return {
    uniforms: u, sunDir, fog,
    get phase() { return phase; },
    update(time, dt, view, whiteout) {
      let i = 0;
      while (i < KEYS.length - 2 && time >= KEYS[i + 1][0]) i++;
      const a = KEYS[i], b = KEYS[i + 1];
      const t = (time - a[0]) / (b[0] - a[0]);
      mix(u.uTop.value, a, b, 1, t); mix(u.uMid.value, a, b, 2, t); mix(horizon, a, b, 3, t);
      mix(u.uSunCol.value, a, b, 4, t); mix(sun.color, a, b, 4, t);
      sun.intensity = a[5] + (b[5] - a[5]) * t;
      mix(hemi.color, a, b, 6, t); mix(hemi.groundColor, a, b, 7, t);
      hemi.intensity = a[8] + (b[8] - a[8]) * t;
      mix(u.uCloudLit.value, a, b, 9, t); mix(u.uCloudShade.value, a, b, 10, t); mix(u.uWater.value, a, b, 11, t);
      u.uStars.value = a[12] + (b[12] - a[12]) * t;
      // sun arcs from front-right at sunrise, overhead-ish at noon, front-left at sunset
      const day = time < 0.97 ? time : time - 1;
      const k = (day + 0.03) / 0.69; // 0..1 while the sun is up
      const el = Math.sin(k * Math.PI) * 0.95 + 0.02, az = 0.75 - k * 1.9;
      u.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
      u.uMoon.value.set(0.36, 0.42, -0.83).normalize();
      const night = u.uStars.value;
      sunDir.copy(u.uSun.value);
      if (sunDir.y < 0.05) sunDir.y = 0.05;
      sunDir.lerp(u.uMoon.value, night).normalize();
      sun.position.copy(sunDir);
      // whiteout while inside a cloud
      u.uWhite.value = whiteout * 0.9;
      white.copy(u.uCloudLit.value).lerp(u.uCloudShade.value, 0.3);
      u.uFog.value.copy(horizon).lerp(white, whiteout);
      fog.color.copy(u.uFog.value);
      fog.near = view * 0.22 * (1 - whiteout) - 20 * whiteout;
      fog.far = view * 0.97 * (1 - whiteout) + 90 * whiteout;
      u.uTime.value = (u.uTime.value + dt) % 600;
      phase = time < 0.12 || time >= 0.97 ? 'Sunrise' : time < 0.55 ? 'Day' : time < 0.68 ? 'Sunset' : 'Night';
    },
  };
}
