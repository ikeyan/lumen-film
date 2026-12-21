import assert from "node:assert/strict";
import {
  state,
  beginWind,
  aimWind,
  releaseWind,
  reset,
  points,
  count,
  update,
  heightField,
  shape,
  N,
  halfAngle,
} from "./film.ts";
import { view, frame, ruler } from "./camera.ts";
for (const a of [0, 44.4, 90, 180]) {
  state.beamAngle = a;
  assert.equal(halfAngle(), (a * Math.PI) / 360);
  assert.ok(Number.isFinite(Math.sin(halfAngle())));
}
const fixed = update(0).slice();
frame(1200, 800, 3, 0.5, 0.5, 0.5, 0.5);
assert.equal((view.w * 1200) / 1200, 1 / 3);
assert.ok(Math.abs(view.w / 1200 - view.h / 800) < 1e-10);
assert.deepEqual(update(0), fixed);
const first = ruler(1200, 32);
frame(1200, 800, 1000, 0.5, 0.5, 0.5, 0.5);
assert.equal(view.zoom, 6);
assert.notEqual(ruler(1200, 32).label, first.label);
frame(1200, 800, 0.01, 0.5, 0.5, 0.5, 0.5);
assert.equal(view.zoom, 1);
assert.deepEqual(update(0), fixed);
state.dust = 1;
state.bubbles = 0;
function run(dx, events = 1) {
  reset();
  if (dx !== null) {
    beginWind(0.5, 0.5, 1, 1);
    for (let i = 1; i <= events; i++) aimWind((dx * i) / events, 0, 100);
  }
  for (let i = 0; i < 4; i++) update(0.08);
  const sample = points.slice(0, count * 4);
  const center = (N / 2) * N + N / 2;
  const depth = heightField[center],
    leak = shape[4 * center + 1],
    inverse = shape[4 * (center + 10) + 2];
  releaseWind();
  for (let i = 0; i < 48; i++) update(0.08);
  assert.equal(heightField[center], 0);
  return { sample, depth, leak, inverse, after: points.slice(0, count * 4) };
}
const still = run(null),
  normal = run(0),
  parallel = run(100);
assert.equal(still.depth, 0);
assert.ok(normal.depth > 0 && normal.inverse > 0 && normal.leak > 0);
assert.ok(parallel.depth < 1e-12);
assert.deepEqual(parallel, run(100, 200));
assert.notDeepEqual(still.after, parallel.after);
let active = 0;
for (let i = 0; i < still.sample.length; i += 4) {
  const x = still.sample[i] - 0.5,
    y = still.sample[i + 1] - 0.5;
  if (Math.hypot(x, y) > 0.075) continue;
  assert.ok(normal.sample[i + 2] < still.sample[i + 2]);
  active++;
}
assert.ok(active > 0);
console.log(
  "Fixed world, projection, angle range, wind deformation, leakage and dust passed",
);
