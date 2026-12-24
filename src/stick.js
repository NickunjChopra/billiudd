// Touch joystick response. REACH: full deflection as a fraction of the smaller screen side.
export const STICK = { REACH: 0.24, DEAD: 0.14 };

// dx, dy in units of the radius. Radial, so direction is kept; gentle until a real full push.
export function stickCurve(dx, dy, out) {
  const len = Math.hypot(dx, dy);
  const t = Math.min(1, Math.max(0, (len - STICK.DEAD) / (1 - STICK.DEAD)));
  const k = t > 0 ? (0.3 * t + 0.7 * t ** 4) / len : 0;
  out.x = dx * k;
  out.y = dy * k;
  return out;
}
