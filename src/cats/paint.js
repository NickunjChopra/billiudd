// Canvas textures: fur markings painted per texel from the surface direction, and the face expression atlas.
import * as THREE from 'three';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// coverage of a signed distance (positive = inside)
export const edge = (d, soft = 0.012) => clamp01(d / soft + 0.5);
// 1 inside an ellipsoidal patch around c (direction space), with a slightly wavy border
export function patch(x, y, z, cx, cy, cz, r, wobble = 0.05) {
  const l = Math.hypot(cx, cy, cz);
  const d = Math.hypot(x - cx / l, y - cy / l, z - cz / l);
  return edge(r + wobble * (Math.sin(x * 11 + y * 7) + Math.sin(z * 13 - y * 9)) * 0.5 - d);
}

function canvasTexture(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return [t, cv.getContext('2d')];
}

export const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
export const mix = (out, c, a) => {
  if (a <= 0) return;
  for (let i = 0; i < 3; i++) out[i] += (c[i] - out[i]) * a;
};

// colorAt(x, y, z, out): unit direction of the sphere vertex -> rgb (0..255)
export function markingTexture(w, h, colorAt) {
  const [t, ctx] = canvasTexture(w, h);
  const img = ctx.createImageData(w, h), out = [0, 0, 0];
  for (let py = 0; py < h; py++) {
    const th = ((py + 0.5) / h) * Math.PI, st = Math.sin(th), y = Math.cos(th);
    for (let px = 0; px < w; px++) {
      const ph = ((px + 0.5) / w) * Math.PI * 2;
      colorAt(-Math.cos(ph) * st, y, Math.sin(ph) * st, out);
      const i = (py * w + px) * 4;
      img.data[i] = out[0]; img.data[i + 1] = out[1]; img.data[i + 2] = out[2]; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Face patch extents in head direction space
export const FACE = { x: 0.8, y0: -0.68, y1: 0.48 };
export const EXPR = { open: 0, blink: 1, happy: 2, ouch: 3, wide: 4 };
const CW = 512, CH = 384;

export function faceTexture(look) {
  const [t, g] = canvasTexture(CW * 2, CH * 3);
  const X = (dx) => CW / 2 + (dx / FACE.x) * (CW / 2);
  const Y = (dy) => ((FACE.y1 - dy) / (FACE.y1 - FACE.y0)) * CH;
  const U = CW / (2 * FACE.x); // px per direction unit
  const oval = (x, y, rx, ry, fill, rot = 0) => {
    g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
  };
  const line = (w, color, draw) => {
    g.lineWidth = w; g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); draw(); g.stroke();
  };
  const { ink, lid } = look;
  const ex = look.eyeX, ey = look.eyeY, rx = look.eyeRx * U, ry = look.eyeRy * U;

  const openEye = (x, y, side, wide) => {
    const sx = rx * (wide ? 1.08 : 1), sy = ry * (wide ? 1.1 : 1);
    if (look.rim) oval(x, y, sx + 7, sy + 7, look.rim);
    oval(x, y, sx, sy, '#2b1612');
    const grad = g.createLinearGradient(0, y - sy, 0, y + sy);
    grad.addColorStop(0.15, look.iris[0]); grad.addColorStop(0.6, look.iris[1]); grad.addColorStop(1, look.iris[2]);
    oval(x, y + 2, sx - 6, sy - 7, grad);
    oval(x, y - (wide ? 0 : 3), sx * (wide ? 0.34 : 0.6), sy * (wide ? 0.34 : 0.63), '#190c0c');
    oval(x - sx * 0.3, y - sy * 0.38, sx * 0.33, sy * 0.27, '#fff', -0.4);
    oval(x + sx * 0.36, y + sy * 0.36, sx * 0.15, sy * 0.13, '#fff');
    oval(x + sx * 0.05, y + sy * 0.68, sx * 0.3, sy * 0.1, 'rgba(255,255,255,0.35)');
    // upper lid line and a tiny outer lash
    line(9, ink, () => g.ellipse(x, y, sx, sy, 0, Math.PI * 1.12, Math.PI * 1.88));
    if (look.brow) { // stern: the cowl cuts across the top of the eye, lower towards the nose
      g.beginPath();
      g.moveTo(x + side * (sx + 14), y - sy * 0.85); g.lineTo(x - side * (sx + 12), y - sy * 0.12);
      g.lineTo(x - side * (sx + 12), y - sy - 16); g.lineTo(x + side * (sx + 14), y - sy - 16);
      g.closePath(); g.fillStyle = look.brow; g.fill();
    }
    if (look.lash) line(8, ink, () => {
      g.moveTo(x + side * sx * 0.82, y - sy * 0.55);
      g.quadraticCurveTo(x + side * sx * 1.1, y - sy * 0.72, x + side * sx * 1.25, y - sy * 0.95);
    });
  };

  for (const [name, cell] of Object.entries(EXPR)) {
    g.save();
    g.translate((cell % 2) * CW, Math.floor(cell / 2) * CH);
    g.beginPath(); g.rect(0, 0, CW, CH); g.clip();

    // blush
    for (const s of [-1, 1]) {
      const bx = X(s * 0.6), by = Y(look.eyeY - 0.25);
      const grad = g.createRadialGradient(bx, by, 0, bx, by, 46);
      grad.addColorStop(0, look.blush); grad.addColorStop(0.55, look.blush); grad.addColorStop(1, 'rgba(255,120,140,0)');
      g.save(); g.translate(bx, by); g.scale(1, 0.6); g.translate(-bx, -by);
      oval(bx, by, 46, 46, grad);
      g.restore();
    }

    for (const s of [-1, 1]) {
      const x = X(s * ex), y = Y(ey);
      if (name === 'open' || name === 'wide') openEye(x, y, s, name === 'wide');
      else if (name === 'blink') line(13, lid, () => { g.moveTo(x - rx * 0.85, y + 4); g.quadraticCurveTo(x, y + ry * 0.55, x + rx * 0.85, y + 4); });
      else if (name === 'happy') line(15, lid, () => { g.moveTo(x - rx * 0.85, y + ry * 0.25); g.quadraticCurveTo(x, y - ry * 0.75, x + rx * 0.85, y + ry * 0.25); });
      else line(15, lid, () => { // ">" on screen left, "<" on screen right
        const d = x < CW / 2 ? 1 : -1;
        g.moveTo(x - d * rx * 0.75, y - ry * 0.55); g.lineTo(x + d * rx * 0.6, y); g.lineTo(x - d * rx * 0.75, y + ry * 0.55);
      });
    }

    // nose and "w" mouth, close to the eyes
    const nx = X(0), ny = Y(look.eyeY - 0.19);
    g.beginPath();
    g.moveTo(nx - 19, ny - 7);
    g.quadraticCurveTo(nx, ny - 17, nx + 19, ny - 7);
    g.quadraticCurveTo(nx + 12, ny + 9, nx, ny + 13);
    g.quadraticCurveTo(nx - 12, ny + 9, nx - 19, ny - 7);
    g.fillStyle = '#f0768c'; g.fill();
    line(4, ink, () => g.stroke());
    oval(nx - 6, ny - 6, 5, 3, 'rgba(255,255,255,0.75)');
    const my = ny + 22;
    if (name === 'happy' || name === 'ouch' || name === 'wide') {
      const r = name === 'happy' ? 27 : 17;
      g.beginPath();
      if (name === 'happy') { g.moveTo(nx - r, my + 6); g.quadraticCurveTo(nx, my + 2, nx + r, my + 6); g.bezierCurveTo(nx + r * 0.8, my + 50, nx - r * 0.8, my + 50, nx - r, my + 6); }
      else g.ellipse(nx, my + 17, r * 0.8, r, 0, 0, Math.PI * 2);
      g.fillStyle = '#7d2b36'; g.fill();
      g.save(); g.clip(); oval(nx, my + (name === 'happy' ? 38 : 34), 16, 12, '#ff8fa0'); g.restore();
      line(7, ink, () => { g.moveTo(nx, ny + 13); g.lineTo(nx, my + 3); });
    }
    line(7, ink, () => {
      g.moveTo(nx, ny + 13); g.lineTo(nx, my);
      g.moveTo(nx - 36, my); g.quadraticCurveTo(nx - 26, my + 17, nx - 13, my + 13); g.quadraticCurveTo(nx - 3, my + 10, nx, my);
      g.quadraticCurveTo(nx + 3, my + 10, nx + 13, my + 13); g.quadraticCurveTo(nx + 26, my + 17, nx + 36, my);
    });
    g.restore();
  }
  t.repeat.set(0.5, 1 / 3);
  return t;
}

export function showExpr(tex, cell) {
  tex.offset.set((cell % 2) * 0.5, 1 - (Math.floor(cell / 2) + 1) / 3);
}
