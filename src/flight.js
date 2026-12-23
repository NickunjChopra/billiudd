// Pure flight model: no DOM, no rendering. Frame-rate independent (fixed sub-steps + exponential damping).
import * as THREE from 'three';

export const F = {
  MIN: 38, CRUISE: 70, MAX: 170,
  YAW_RATE: 1.265, PITCH: 0.85, BANK: 0.9,
  SKIM: 14, CEIL: 340, HULL: 1.6,
  TUMBLE: 0.9, IMMUNE: 1.2,
  GRAVITY: 36, GRAZE: 16, WALL: 4,
};
const H = 1 / 120;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function forwardOf(yaw, pitch, out) {
  const c = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
}

export function createFlight(terrain) {
  const pos = new THREE.Vector3(0, 40, 0);
  const prev = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1);
  const n = new THREE.Vector3();
  const r = new THREE.Vector3();
  const s = {
    pos, prev, fwd,
    yaw: 0, pitch: 0, bank: 0, yawRate: 0, speed: F.CRUISE,
    tumble: 0, spin: 0, immune: 0, skim01: 0, boost: 0, clearance: 40, overWater: false, distance: 0,
    events: [], // 'bump' | 'splash' | 'graze', drained by the caller
  };
  let escape = 0, escapePitch = 0.5, chain = 0;

  function reset(x, y, z, yaw = 0) {
    pos.set(x, Math.max(y, terrain.surfaceAt(x, z) + 8), z);
    prev.copy(pos);
    Object.assign(s, { yaw, pitch: 0, bank: 0, yawRate: 0, speed: F.CRUISE, tumble: 0, spin: 0, immune: 0, skim01: 0, boost: 0, distance: 0 });
    s.clearance = pos.y - terrain.surfaceAt(x, z);
    s.events.length = 0;
    escape = chain = 0;
    forwardOf(s.yaw, s.pitch, fwd);
  }

  // Extra speed from a ring: an immediate kick that drag later bleeds off.
  function kick(amount) {
    s.speed = Math.min(F.MAX, s.speed + amount);
    s.boost = 1;
  }

  function bounce(normal, water) {
    const d = fwd.dot(normal);
    r.copy(fwd);
    if (d < 0) r.addScaledVector(normal, -2 * d);
    r.y += 0.45;
    r.normalize();
    if (Math.hypot(r.x, r.z) > 0.2) s.yaw = Math.atan2(-r.x, -r.z);
    chain = escape > 0 ? Math.min(chain + 1, 4) : 0;
    escapePitch = clamp(Math.asin(clamp(r.y, -1, 1)), 0.35 + chain * 0.2, 1.15);
    s.pitch = Math.max(s.pitch, escapePitch * 0.6);
    escape = F.TUMBLE;
    s.yawRate = 0;
    if (s.tumble === 0) {
      s.speed = Math.max(F.MIN, s.speed * 0.55);
      s.tumble = 1;
      s.events.push(water ? 'splash' : 'bump');
    }
    s.immune = F.IMMUNE;
  }

  function sub(h, ix, iy) {
    const ground = terrain.surfaceAt(pos.x, pos.z);
    const clear = pos.y - ground;

    let yawTarget = -ix * F.YAW_RATE;
    let pitchTarget = iy * F.PITCH;
    // Flare: diving close to the ground flattens out, so skimming is easy.
    if (pitchTarget < 0) pitchTarget *= clamp((clear - 3) / (6 + s.speed * 0.2), 0, 1);
    // Beginner lift: no pitch input and something rising ahead.
    if (iy > -0.15 && iy < 0.15 && s.speed < 120) {
      let need = 0;
      for (let t = 0.45; t < 1.4; t += 0.45) {
        const d = s.speed * t;
        const sy = terrain.surfaceAt(pos.x + fwd.x * d, pos.z + fwd.z * d) + 6;
        if (sy > pos.y) need = Math.max(need, Math.atan2(sy - pos.y, d));
      }
      if (need > 0) pitchTarget = Math.min(0.75, need * 1.35);
      else if (clear < 4) pitchTarget = Math.max(pitchTarget, (4 - clear) * 0.05);
    }
    if (pitchTarget > 0) pitchTarget *= clamp((F.CEIL - pos.y) / 45, 0, 1);
    if (pos.y > F.CEIL) pitchTarget = Math.min(pitchTarget, -Math.min(0.4, (pos.y - F.CEIL) * 0.02));

    let pitchK = iy === 0 ? 2.65 : 3.5;
    if (escape > 0) {
      escape = Math.max(0, escape - h);
      pitchTarget = Math.max(pitchTarget, escapePitch);
      yawTarget *= 0.25;
      pitchK = 6;
    }
    s.yawRate = damp(s.yawRate, yawTarget, 4.95, h);
    s.yaw += s.yawRate * h;
    s.pitch = damp(s.pitch, pitchTarget, pitchK, h);
    s.bank = damp(s.bank, (s.yawRate / F.YAW_RATE) * F.BANK, 6.6, h);

    s.skim01 = clamp((F.SKIM - clear) / (F.SKIM - 3), 0, 1);
    s.speed -= Math.sin(s.pitch) * F.GRAVITY * h;
    s.speed += s.skim01 * 16 * h;
    s.speed = damp(s.speed, F.CRUISE, s.speed > F.CRUISE ? 0.3 : 0.55, h);
    s.speed = clamp(s.speed, F.MIN, F.MAX);
    s.boost = Math.max(0, s.boost - h / 1.6);

    forwardOf(s.yaw, s.pitch, fwd);
    const ox = pos.x, oz = pos.z;
    pos.addScaledVector(fwd, s.speed * h);

    let surf = terrain.surfaceAt(pos.x, pos.z);
    if (pos.y < surf + F.HULL) {
      const wall = surf + F.HULL - pos.y > F.WALL;
      terrain.normalAt(pos.x, pos.z, n);
      const impact = -fwd.dot(n) * s.speed;
      const water = terrain.heightAt(pos.x, pos.z) < 0;
      if (wall) {
        // Do not teleport up a cliff: stay on this side, turn away and climb.
        pos.x = ox; pos.z = oz;
        if (n.y > 0.9) n.set(-fwd.x, 0.5, -fwd.z).normalize();
        bounce(n, false);
        pos.y += 45 * h;
        surf = terrain.surfaceAt(ox, oz);
      } else if (impact > F.GRAZE) {
        bounce(n, water);
      } else {
        if (s.pitch < 0.05) s.pitch = damp(s.pitch, 0.08, 14, h);
        if (s.events.length === 0) s.events.push('graze');
      }
      if (pos.y < surf + F.HULL) pos.y = surf + F.HULL;
    }

    if (s.immune > 0) s.immune = Math.max(0, s.immune - h);
    else {
      const hit = terrain.hitProp(pos, 1.1);
      if (hit) bounce(hit.normal, false);
    }

    s.distance += s.speed * h;
    if (s.tumble > 0) {
      s.tumble -= h / F.TUMBLE;
      if (s.tumble < 1e-6) s.tumble = 0;
    }
    s.clearance = pos.y - surf;
    s.overWater = surf <= 0 && terrain.heightAt(pos.x, pos.z) < 0;
  }

  function update(dt, input) {
    if (!(dt > 0)) return;
    prev.copy(pos);
    const steps = Math.ceil(dt / H - 1e-6);
    const h = dt / steps;
    const ix = clamp(input.x, -1, 1), iy = clamp(input.y, -1, 1);
    for (let i = 0; i < steps; i++) sub(h, ix, iy);
    // One full playful turn that eases out and lands exactly upright.
    const p = 1 - s.tumble;
    s.spin = s.tumble > 0 ? Math.PI * 2 * (1 - (1 - p) ** 2.2) : 0;
    forwardOf(s.yaw, s.pitch, fwd);
  }

  return { state: s, update, reset, kick };
}
