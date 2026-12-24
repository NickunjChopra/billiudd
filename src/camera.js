// Chase camera (angles are damped rather than position, so it never falls behind at speed) and the menu orbit.
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const DEG = Math.PI / 180;
// The cat sits close when slow and further off the faster it goes.
const reachFor = (speed) => 0.78 + 0.67 * clamp((speed - 38) / 132, 0, 1);

export function createCameraRig(world) {
  const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 4000);
  camera.rotation.order = 'YXZ';
  let yaw = 0, pitch = 0, roll = 0, fov = 62, shake = 0, t = 0, blend = 1, reach = 1;
  const from = { az: Math.PI, dist: 9, up: 0.6, fov: 50, drop: 0 };
  const now = { az: 0, dist: 9, up: 3, fov: 62, drop: 0.25 };
  const portrait = () => camera.aspect < 1;

  // Orbit the cat: az 0 is behind a cat heading -Z. drop = how far below centre the cat sits (0..1 of half height).
  function place(cat, o, camRoll) {
    camera.position.set(cat.x + Math.sin(o.az) * o.dist, cat.y + o.up, cat.z + Math.cos(o.az) * o.dist);
    const floor = world.surfaceAt(camera.position.x, camera.position.z) + 2;
    if (camera.position.y < floor) camera.position.y = floor;
    const elev = Math.atan2(cat.y - camera.position.y, o.dist);
    camera.rotation.set(elev + Math.atan(o.drop * Math.tan((o.fov * DEG) / 2)), o.az, camRoll);
    if (Math.abs(camera.fov - o.fov) > 0.01) { camera.fov = o.fov; camera.updateProjectionMatrix(); }
  }

  function orbit(dt, cat) {
    t += dt;
    now.az = Math.PI + Math.sin(t * 0.28) * 0.38;
    now.dist = portrait() ? 10.5 : 8;
    now.up = 1.1 + Math.sin(t * 0.21) * 0.25;
    now.fov = 48;
    now.drop = 0;
    place(cat, now, 0);
  }

  // Start the swing from the menu view round to behind the cat.
  function beginChase(s) {
    Object.assign(from, now);
    yaw = s.yaw; pitch = 0; roll = 0; fov = portrait() ? 76 : 62;
    reach = reachFor(s.speed);
    blend = 0;
  }

  function chase(dt, s) {
    t += dt;
    yaw = damp(yaw, s.yaw, 4.6, dt);
    pitch = damp(pitch, s.pitch, 3.3, dt);
    roll = damp(roll, s.bank * 0.22, 4.4, dt);
    const speed01 = clamp((s.speed - 55) / 100, 0, 1);
    fov = damp(fov, (portrait() ? 76 : 62) + speed01 * (portrait() ? 14 : 20), 2.2, dt);
    reach = damp(reach, reachFor(s.speed), 2.4, dt);
    const dist = (portrait() ? 12.4 : 7.8) * reach;
    now.az = yaw;
    now.dist = dist * Math.cos(pitch * 0.6);
    now.up = dist * 0.3 - Math.sin(pitch * 0.7) * dist * 0.85;
    now.fov = fov;
    now.drop = 0.25;
    if (blend < 1) {
      blend = Math.min(1, blend + dt / 1.7);
      const k = blend * blend * (3 - 2 * blend);
      let da = from.az - now.az;
      da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
      now.az += da * (1 - k);
      for (const p of ['dist', 'up', 'fov', 'drop']) now[p] = from[p] + (now[p] - from[p]) * k;
    }
    place(s.pos, now, roll);
    if (shake > 0.001) {
      camera.position.x += Math.sin(t * 47) * shake;
      camera.position.y += Math.sin(t * 61) * shake;
      shake *= Math.exp(-dt * 7);
    }
  }

  return {
    camera, orbit, chase, beginChase,
    bump(a) { shake = a; },
    resize(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); },
  };
}
