import assert from "node:assert/strict";
import {
  aimWind,
  beamSlope,
  beginWind,
  releaseWind,
  reset,
  state,
  update,
  points,
  count,
} from "./film.ts";
state.beamAngle = 0;
assert.equal(beamSlope(), 0);
state.beamAngle = 44.4;
assert.ok(Math.abs(beamSlope() - 0.408) < 0.001);
state.refraction = 1;
const raw = update(0).slice();
state.refraction = 11.6;
const scaled = update(0);
for (let i = 0; i < raw.length; i += 2)
  assert.ok(Math.abs(scaled[i] - raw[i] * 11.6) < 1e-4);
function run(dx, events = 1) {
  reset();
  if (dx !== null) {
    beginWind(0.5, 0.5, 1000, 1000);
    for (let i = 1; i <= events; i++) aimWind((dx * i) / events, 0, 100);
  }
  update(0.08);
  const initial = points.slice(0, count * 4);
  releaseWind();
  for (let i = 0; i < 45; i++) update(0.08);
  return [initial, points.slice(0, count * 4)];
}
const [still, rest] = run(null);
const [normal] = run(0);
const [parallel, released] = run(100);
assert.deepEqual(parallel, run(100, 200)[0]);
assert.deepEqual(rest, released);
let samples = 0;
for (let i = 0; i < still.length; i += 4) {
  const x = still[i] - 0.5,
    y = still[i + 1] - 0.5;
  if (Math.hypot(x, y) > 0.15) continue;
  assert.ok(
    x * (normal[i] - still[i]) + y * (normal[i + 1] - still[i + 1]) >= 0,
  );
  assert.ok(parallel[i] > still[i]);
  assert.equal(parallel[i + 1], still[i + 1]);
  samples++;
}
assert.ok(samples > 0);
console.log(
  "Beam slope, gradient scaling, radial and parallel wind, event independence and decay passed",
);
