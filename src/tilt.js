// Tilt steering from the phone's motion sensors. However the phone is held when a flight starts counts as "level".
const RAD = Math.PI / 180;
const ROLL = 24 * RAD, PITCH = 18 * RAD, DEAD = 0.07; // full deflection angles, dead zone
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const shape = (v) => {
  const a = Math.min(1, Math.abs(v));
  return a < DEAD ? 0 : (Math.sign(v) * (a - DEAD)) / (1 - DEAD);
};

// Which way is up, seen from the screen. Using this vector avoids the angle jumps of beta/gamma near upright.
export function attitude(beta, gamma, screenAngle, out) {
  const b = beta * RAD, g = gamma * RAD, s = screenAngle * RAD;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  const sx = ux * Math.cos(s) - uy * Math.sin(s), sy = ux * Math.sin(s) + uy * Math.cos(s);
  out.roll = Math.asin(Math.max(-1, Math.min(1, -sx))); // right side down: positive
  out.pitch = Math.atan2(sy, uz); // flat 0, upright 90 degrees
  return out;
}

export function createTilt() {
  const now = { roll: 0, pitch: 0 }, zero = { roll: 0, pitch: 0 };
  let seen = false, on = false, level = false, angle = 0;
  const screenAngle = () => screen.orientation?.angle ?? window.orientation ?? 0;

  function read(e) {
    if (e.beta === null || e.gamma === null) return; // no sensor
    const a = screenAngle();
    if (a !== angle) { angle = a; level = false; } // the screen rotated: level again
    attitude(e.beta, e.gamma, a, now);
    seen = true;
  }

  return {
    x: 0, y: 0,
    get on() { return on; },
    // Resolves to true when the sensors deliver. Call from a tap: iPhones ask for permission.
    async start() {
      const D = window.DeviceOrientationEvent;
      if (!D) return false;
      try {
        if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false;
      } catch { return false; }
      seen = false;
      addEventListener('deviceorientation', read);
      for (let i = 0; i < 12 && !seen; i++) await new Promise((r) => setTimeout(r, 100));
      if (!seen) { removeEventListener('deviceorientation', read); return false; }
      on = true; level = false;
      return true;
    },
    stop() { on = false; removeEventListener('deviceorientation', read); this.x = this.y = 0; },
    recentre() { level = false; },
    update() {
      if (!on || !seen) return;
      if (!level) { zero.roll = now.roll; zero.pitch = now.pitch; level = true; }
      this.x = shape(wrap(now.roll - zero.roll) / ROLL);
      this.y = shape(wrap(now.pitch - zero.pitch) / PITCH); // top towards you: climb
    },
  };
}
