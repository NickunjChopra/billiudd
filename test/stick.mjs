import test from 'node:test';
import assert from 'node:assert/strict';
import { STICK, stickCurve } from '../src/stick.js';
const at = (r, a = 0) => stickCurve(r * Math.cos(a), r * Math.sin(a), {});
const mag = (r, a) => Math.hypot(at(r, a).x, at(r, a).y);

test('nothing inside the dead zone', () => {
  for (const r of [0, STICK.DEAD / 2, STICK.DEAD - 1e-9]) for (let a = 0; a < 6.28; a += 0.5) assert.equal(mag(r, a), 0);
});
test('part pushes are minor adjustments', () => {
  assert.ok(mag(0.5) < 0.25);
  assert.ok(mag(0.8) < 0.55);
});
test('full push is full deflection in 8 directions, and never more', () => {
  for (let i = 0; i < 8; i++) for (const r of [1, 1.7]) assert.ok(Math.abs(mag(r, i * Math.PI / 4) - 1) < 1e-9);
});
test('direction is preserved', () => {
  for (let a = -3; a < 3; a += 0.4) assert.ok(Math.abs(Math.atan2(at(0.7, a).y, at(0.7, a).x) - a) < 1e-9);
});
test('monotonic', () => {
  for (let r = 0.01, last = 0; r <= 1.2; r += 0.01) { assert.ok(mag(r) >= last); last = mag(r); }
});
