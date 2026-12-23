import test from 'node:test';
import assert from 'node:assert/strict';
import { attitude } from '../src/tilt.js';
const D = 180 / Math.PI, at = (b, g, a = 0) => { const o = attitude(b, g, a, {}); return [o.roll * D, o.pitch * D]; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.5, `${a} vs ${b}`);

test('portrait: right side down steers right, top towards you climbs', () => {
  assert.ok(at(45, 20)[0] > 10);
  assert.ok(at(45, -20)[0] < -10);
  assert.ok(at(60, 0)[1] > at(45, 0)[1]);
});
test('no jump when the phone passes upright (beta/gamma flip representation)', () => {
  const a = at(89, 3), b = at(91, 3), c = at(180 - 89, 3 - 180);
  near(a[0], b[0]); near(a[0], c[0]); near(a[1], c[1]);
});
test('landscape: both rotations work the same way', () => {
  // angle 90: phone turned anticlockwise, right edge up. Leaning back 45 degrees with no roll is gamma -45.
  near(at(0, -45, 90)[0], 0); near(at(0, -45, 90)[1], 45);
  assert.ok(at(0, -60, 90)[1] > 45);
  near(at(0, 45, 270)[0], 0); near(at(0, 45, 270)[1], 45);
  // the user's right is the phone's bottom edge at 90; bottom edge down is positive beta
  assert.ok(at(15, -45, 90)[0] > 10);
  assert.ok(at(-15, 45, 270)[0] > 10);
});
