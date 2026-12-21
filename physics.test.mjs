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
state.beamAngle = 1;
assert.equal(state.strength, 3);
state.strength = 1; // reference jet for the unit-displacement tests
const fixed = update(0).slice();
frame(1200, 800, 3, 0.5, 0.5, 0.5, 0.5);
assert.equal(view.w, 1200 / (552 * 3));
assert.ok(Math.abs(view.w / 1200 - view.h / 800) < 1e-10);
assert.deepEqual(update(0), fixed);
const first = ruler(1200, 100);
frame(1200, 800, 1000, 0.5, 0.5, 0.5, 0.5);
assert.equal(view.zoom, 6);
assert.notEqual(ruler(1200, 100).label, first.label);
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

// Compare the same particles and the optical gradient at matching times.
// This cancels ambient drift, gravity, evaporation and the elapsed clock.
state.dust = 0;
state.bubbles = 1;
state.beamAngle = 1;
function history(tilt) {
  reset();
  if (tilt !== null) {
    beginWind(0.5, 0.5, 1, 1);
    aimWind(tilt, 0, 100);
  }
  const samples = [];
  for (let i = 1; i <= 115; i++) {
    const field = update(0.08);
    if (i === 10) releaseWind();
    if ([10, 15, 30, 60, 115].includes(i)) {
      if (i >= 60) assert.ok(heightField.every((z) => z === 0));
      samples.push({ xy: points.slice(0, count * 4), gradient: field.slice() });
    }
  }
  return samples;
}
const reference = history(null);
for (const tilt of [0, 100]) {
  const historyWithWind = history(tilt);
  const displacement = historyWithWind.map(({ xy }, k) => {
    const free = reference[k].xy;
    let sum = 0,
      n = 0;
    for (let i = 0; i < free.length; i += 4) {
      if (Math.hypot(free[i] - 0.5, free[i + 1] - 0.5) > 0.12) continue;
      sum += Math.hypot(xy[i] - free[i], xy[i + 1] - free[i + 1]);
      n++;
    }
    return (sum / n) * 100000;
  });
  assert.ok(displacement[1] > displacement[0]);
  assert.ok(displacement[2] > displacement[1]);
  assert.ok(displacement[3] > displacement[2]);
  assert.ok(displacement[4] >= displacement[3] * 0.99);
  const last = historyWithWind.at(-1);
  let changed = 0;
  for (let i = 0; i < last.gradient.length; i += 2)
    if (Math.abs(last.gradient[i] - reference.at(-1).gradient[i]) > 0.01)
      changed++;
  assert.ok(changed > 100);
  assert.deepEqual(update(0), last.gradient);
  assert.deepEqual(points.slice(0, count * 4), last.xy);
  console.log(
    "Mean bubble travel vs calm (µm), tilt input",
    tilt,
    displacement.map((x) => x.toFixed(2)),
    "gradient cells changed",
    changed,
  );
}
reset();
assert.deepEqual(update(0), fixed);
import { shearSpeed } from "./motion.ts";
const front = shearSpeed(1.5, 0.64, 0, 100000);
const mid = shearSpeed(1.5, 0.64, 0.5, 100000);
const back = shearSpeed(1.5, 0.64, 1, 100000);
assert.ok(front > mid && mid > back);
assert.ok(
  front - back >
    shearSpeed(1.5, 1.35, 0, 100000) - shearSpeed(1.5, 1.35, 1, 100000),
);
console.log(
  "Shear speed difference across accessible depths (µm/s)",
  (front - back) * 100000,
);
reset();
beginWind(0.83, 0.31, 1, 1);
const excursion = [];
for (let i = 0; i < 24; i++) {
  update(1 / 60);
  const volume = heightField.reduce((a, z) => a + z, 0);
  assert.ok(Math.abs(volume) / heightField.length < 1e-9);
  assert.ok(heightField.some((z) => z < 0));
  assert.ok(
    heightField.every(
      (z, k) =>
        Math.abs(z) < 0.006 &&
        (z === 0 ||
          ((k % N) / (N - 1) - 0.5) ** 2 +
            (Math.floor(k / N) / (N - 1) - 0.5) ** 2 <
            0.25),
    ),
  );
  assert.ok(
    points
      .subarray(0, count * 4)
      .every(
        (x, k) =>
          k % 4 !== 0 || (x - 0.5) ** 2 + (points[k + 1] - 0.5) ** 2 <= 0.25,
      ),
  );
  if (i >= 12)
    excursion.push(
      heightField[Math.round(0.31 * (N - 1)) * N + Math.round(0.83 * (N - 1))],
    );
}
assert.ok(Math.max(...excursion) - Math.min(...excursion) > 0.0001);
releaseWind();
for (let i = 0; i < 8; i++) update(0.08);
assert.ok(heightField.every((z) => z === 0));
console.log("Pinned disk, volume constraint and pressure fluctuations passed");

import {
  observation,
  phase,
  directPhase,
  survival,
  fraction,
} from "./scattering.ts";
const overhead = observation(0),
  oblique = observation(Math.sin(0.91) / 1.333);
assert.equal(state.power, 2.5);
assert.equal(state.variation, 0.6);
assert.ok(phase(1) > phase(0.5) && phase(0.5) > phase(0));
let integral = 0;
for (let i = 0; i < 10000; i++)
  integral += phase((2 * i + 1) / 10000 - 1) / 10000;
assert.ok(Math.abs(integral - 1) < 1e-6);
assert.equal(survival(0), fraction);
assert.equal(
  directPhase(overhead, 1, fraction),
  directPhase(overhead, -1, fraction),
);
assert.ok(
  directPhase(oblique, 1, fraction) > directPhase(oblique, -1, fraction),
);
for (const eye of [overhead, oblique]) {
  const ratio = (d) =>
    directPhase(eye, 0.36, survival(d)) / (1 - fraction + survival(d));
  assert.ok(ratio(0.1) > 10 * ratio(0.8));
  assert.ok(1 - fraction + survival(0.8) > 0.15);
}
console.log("Normalized phase, viewing angle and guided loss passed");

import { bubbleDiameter, windGain } from "./film.ts";
const band = (lo, hi) =>
  Array.from({ length: 100000 }, (_, i) =>
    bubbleDiameter((i + 0.5) / 100000),
  ).filter((d) => d >= lo && d < hi).length;
assert.ok(Math.abs(band(0.08, 0.12) / band(0.8, 1.2) - 10) < 0.01);
assert.ok(windGain(3, 2) > windGain(3, 1));
assert.ok(windGain(20, 1) > windGain(10, 1));
assert.ok(Number.isFinite(windGain(Number.MAX_VALUE, 10)));
function driven(drafts, drag) {
  reset();
  state.drafts = drafts;
  state.strength = 3;
  if (drag) {
    beginWind(0.5, 0.5, 1, 1);
    aimWind(drag, 0, 100);
  }
  for (let k = 0; k < 12; k++) update(0.05);
  const pts = points.slice(0, count * 4);
  assert.ok(pts.every(Number.isFinite));
  update(0);
  assert.deepEqual(points.slice(0, count * 4), pts);
  return pts;
}
const quiet = driven(0, 0);
assert.equal(quiet.length, 15360 * 4);
function travel(pts) {
  let dist = 0;
  for (let i = 0; i < pts.length; i += 4)
    dist += Math.hypot(quiet[i] - pts[i], quiet[i + 1] - pts[i + 1]);
  return (dist * 4) / pts.length;
}
const air = driven(1, 0);
assert.deepEqual(air, driven(1, 0));
assert.ok(travel(air) > 1e-6);
const horizontal = travel(driven(0, 100));
assert.ok(travel(driven(0, 200)) > horizontal);
console.log("Power law, extended wind range and ambient air passed");
