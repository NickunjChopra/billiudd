// Touch drag, mouse offset, keyboard and phone tilt, merged into one smoothed stick. x: right, y: climb.
import { createTilt } from './tilt.js';
import { STICK, stickCurve } from './stick.js';

const clamp = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
const KEYS = {
  KeyW: 'u', KeyA: 'l', KeyS: 'd', KeyD: 'r',
};

export function createInput(canvas) {
  const held = new Set();
  const tilt = createTilt();
  const push = { x: 0, y: 0 };
  let mode = 'none', id = null, x0 = 0, y0 = 0, tx = 0, ty = 0, enabled = false;

  const api = {
    x: 0, y: 0,
    tilt,
    onStick: null, // (x0, y0, x, y) while dragging, () on release
    force: null, // {x, y} override for tests
    get enabled() { return enabled; },
    set enabled(v) { if (v !== enabled) { enabled = v; neutral(); tilt.recentre(); } },
    update(dt) {
      let gx = 0, gy = 0;
      if (mode === 'keys') {
        gx = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0);
        gy = (held.has('u') ? 1 : 0) - (held.has('d') ? 1 : 0);
      } else if (mode !== 'none') { gx = tx; gy = ty; } // a finger on the screen wins over tilt
      else if (tilt.on && enabled) { tilt.update(); gx = tilt.x; gy = tilt.y; }
      if (api.force) { gx = api.force.x; gy = api.force.y; } else if (!enabled) { gx = 0; gy = 0; }
      const a = 1 - Math.exp(-dt * (mode === 'keys' ? 7.7 : 15.4));
      api.x += (gx - api.x) * a;
      api.y += (gy - api.y) * a;
    },
  };

  function neutral() {
    if (id !== null) api.onStick?.();
    id = null; mode = 'none'; tx = ty = 0;
    held.clear();
  }

  function touchMove(e) {
    const rad = Math.min(innerWidth, innerHeight) * STICK.REACH;
    stickCurve((e.clientX - x0) / rad, (y0 - e.clientY) / rad, push);
    tx = push.x; ty = push.y;
    api.onStick?.(x0, y0, e.clientX, e.clientY);
  }

  addEventListener('pointerdown', (e) => {
    if (!enabled || e.pointerType === 'mouse' || id !== null || e.target.closest?.('button')) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; mode = 'touch';
    touchMove(e);
  });
  addEventListener('pointermove', (e) => {
    if (!enabled) return;
    if (e.pointerType === 'mouse') {
      mode = 'mouse';
      const rad = Math.min(innerWidth, innerHeight) * 0.38;
      const dx = (e.clientX - innerWidth / 2) / rad;
      const dy = (innerHeight / 2 - e.clientY) / rad;
      const len = Math.hypot(dx, dy);
      const k = len > 0.1 ? (len - 0.1) / 0.9 / len : 0;
      tx = clamp(dx * k); ty = clamp(dy * k);
    } else if (e.pointerId === id) touchMove(e);
  });
  const up = (e) => { if (e.pointerId === id) neutral(); };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  document.documentElement.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tx = ty = 0; } });
  addEventListener('keydown', (e) => {
    const k = KEYS[e.code];
    if (!k || !enabled) return;
    e.preventDefault();
    mode = 'keys';
    held.add(k);
  });
  addEventListener('keyup', (e) => held.delete(KEYS[e.code]));
  addEventListener('blur', neutral);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return api;
}
