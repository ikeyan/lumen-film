import { FilmMotion, shearSpeed, viscosity } from "./motion.ts";
export const N = 384;
export const lengthUM = 100000;
// Effective turbidity of the solution, 2 m^-1 at 532 nm (unmeasured).
export function opticalDepth() {
  return state.turbidity * (lengthUM * 1e-6) * (532 / state.wavelength) ** 4;
}
export function halfAngle() {
  return (state.beamAngle * Math.PI) / 360;
}
export function spotRadius(w: number, h: number) {
  return Math.max(0.7, Math.sqrt((w * h) / (1536 * 1024)));
}
export const state = {
  angle: 0,
  wavelength: 532,
  power: 2.5,
  variation: 0.6,
  humidity: 55,
  drafts: 0,
  strength: 3,
  dust: 0,
  beamAngle: 1,

  turbidity: 2,
  bubbles: 1,
  paused: false,
};
let seed = 1112;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const noise = Float32Array.from({ length: 65536 }, () => rand() * 2 - 1);
function field(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b);
  const p = (i + 256 * j) & 65535;
  return (
    (noise[p] * (1 - u) + noise[(p + 1) & 65535] * u) * (1 - v) +
    (noise[(p + 256) & 65535] * (1 - u) + noise[(p + 257) & 65535] * u) * v
  );
}
// Diameters and distances in micrometres. Keep stable identities as density changes.
// Inverse CDF for dN/dd proportional to d^-2 on [0.08, 1.2] µm.
export function bubbleDiameter(u: number) {
  return 1 / ((1 - u) / 0.08 + u / 1.2);
}
const bubbleCount = 15360;
const particles = Array.from({ length: 9216 + 2 * bubbleCount }, (_, i) => {
  const bubble = i >= 9216;
  const normal =
    Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const theta = 2 * Math.PI * rand(),
    radius = 0.499 * Math.sqrt(rand());
  return {
    bubble,
    shiftX: 0,
    shiftY: 0,
    lift: 0,
    x: 0.5 + radius * Math.cos(theta),
    y: 0.5 + radius * Math.sin(theta),
    depth: rand(),
    diameter: bubble
      ? bubbleDiameter(rand())
      : Math.min(4, 0.32 * Math.exp(0.73 * normal)),
    rank: bubble ? (i - 9216) / bubbleCount : i / 4608,
  };
});
// xy = film coordinates, z = integrated 90° scattering weight in µm², w = padding
export const points = new Float32Array(particles.length * 4);
export let count = 0;
const motion = new FilmMotion(lengthUM);
const thickness = new Float32Array(N * N);
function wrap(x: number) {
  return x - Math.floor(x);
}
function thicknessAt(x: number, y: number) {
  const a = x * (N - 1),
    b = y * (N - 1),
    k = Math.floor(a) + Math.floor(b) * N;
  const u = a - Math.floor(a),
    v = b - Math.floor(b);
  return (
    (thickness[k] * (1 - u) + thickness[k + 1] * u) * (1 - v) +
    (thickness[k + N] * (1 - u) + thickness[k + N + 1] * u) * v
  );
}
// One fixed origin per gesture. The target is a unit vector in screen space.
type Jet = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  u: number;
  v: number;
  n: number;
  extension: number;
  alongX: number;
  alongY: number;
  normal: number;
  held: boolean;
  age: number;
  phase: number;
};
const jets: Jet[] = [];
export function beginWind(x: number, y: number, width: number, height: number) {
  releaseWind();
  if ((x - 0.5) ** 2 + (y - 0.5) ** 2 > 0.25) return;
  const radius = Math.min(width, height) * 0.15;
  jets.push({
    x,
    y,
    sx: radius / width,
    sy: radius / height,
    u: 0,
    v: 0,
    n: 1,
    extension: 1,
    alongX: 0,
    alongY: 0,
    normal: 0,
    held: true,
    age: 0,
    phase: 0,
  });
}
export function aimWind(dx: number, dy: number, reach: number) {
  const j = jets.at(-1);
  const d = Math.hypot(dx, dy);
  const tilt = (Math.min(d / reach, 1) * Math.PI) / 2;
  if (j?.held) {
    j.extension = Math.max(1, d / reach);
    j.u = d ? (Math.sin(tilt) * dx) / d : 0;
    j.v = d ? (Math.sin(tilt) * dy) / d : 0;
    j.n = Math.cos(tilt);
  }
  return tilt;
}
export function releaseWind() {
  const j = jets.at(-1);
  if (j) j.held = false;
}
export function windGain(strength: number, extension: number) {
  const value = strength * extension;
  return value <= 4
    ? value
    : 4 +
        Math.log1p(
          4 * (Math.log(strength) + Math.log(extension) - Math.log(4)),
        );
}
// Two smooth stochastic drivers of the depth-averaged liquid. No air grid.
function drafts(t: number, level: number) {
  const n = (speed: number, key: number) => field(t * speed, key);
  const pulse = Math.max(0, n(0.83, 41)) ** 2;
  return [
    {
      x: 0.82 + 0.045 * n(0.5, 53),
      y: 0.34 + 0.06 * n(0.7, 50),
      sx: 0.155,
      sy: 0.155,
      alongX: level * 0.12 * n(1.4, 60),
      alongY: level * (-0.12 + 0.09 * n(0.9, 62)),
      normal: 0,
      held: true,
      age: t,
    },
    {
      x: 0.47 + 0.24 * n(0.32, 83),
      y: 0.51 + 0.22 * n(0.37, 85),
      sx: 0.24,
      sy: 0.24,
      alongX: level * (0.09 * n(1.1, 94) + 0.38 * pulse),
      alongY: level * (0.12 * n(0.74, 98) - 0.28 * pulse),
      normal: 0,
      held: true,
      age: t,
    },
  ];
}
function stepWind(dt: number) {
  for (let i = jets.length - 1; i >= 0; i--) {
    const j = jets[i],
      k = -Math.expm1(-dt / (j.held ? 0.055 : 0.065));
    j.age += dt;
    j.phase = 31 * j.x + 47 * j.y + field(3 * j.age, 11 * j.x + 29 * j.y);
    // Keep increasing beyond horizontal. Compress extreme inputs to keep
    // grid velocities finite without clipping at a fixed gesture length.
    const gain = j.held ? windGain(state.strength, j.extension) : 0;
    j.alongX += (gain * j.u - j.alongX) * k;
    j.alongY += (gain * j.v - j.alongY) * k;
    j.normal += (gain * j.n - j.normal) * k;
    if (!j.held && Math.hypot(j.alongX, j.alongY, j.normal) < 0.001)
      jets.splice(i, 1);
  }
}
// Positive depth points away from the viewer. The deformation is a height
// field. A pair of counter-rotating eddies stirs the thickness texture.
export let deformed = false;
export const shape = new Float32Array(N * N * 4);
export const heightField = new Float32Array(N * N);
const scratch = {
  shearX: 0,
  shearY: 0,
  depth: 0,
  inverseX: 0,
  inverseY: 0,
  pressure: 0,
};
function flow(x: number, y: number) {
  let shearX = 0,
    shearY = 0,
    depth = 0,
    inverseX = 0,
    inverseY = 0,
    pressure = 0;
  for (const j of jets) {
    const rx = (x - j.x) / j.sx,
      ry = (y - j.y) / j.sy,
      r2 = rx * rx + ry * ry;
    if (r2 > 24) continue;
    const f = Math.exp(-0.5 * r2);
    // Pressure modes with continuous, seeded phase noise.
    const phase = j.phase;
    const ripple =
      Math.sin(39 * j.age + phase + 3 * rx - 2 * ry) +
      Math.sin(57 * j.age - phase + 4 * ry + rx) +
      Math.sin(73 * j.age + 2 * phase - 3 * rx - 4 * ry);
    const z = j.normal * f * (0.005 + 0.00032 * ripple);
    depth += z;
    // First-order inverse of a local pinhole contraction around the impact.
    inverseX += ((x - j.x) * z) / 0.55;
    inverseY += ((y - j.y) * z) / 0.55;
    // A normal air jet spreads along the front interface. Once the user
    // lets go the height can relax without continuing to drive the liquid.
    if (j.held) {
      shearX += f * (j.alongX + rx * j.normal);
      shearY += f * (j.alongY + ry * j.normal);
    }
    pressure +=
      f *
      (j.normal * (1 + 0.064 * ripple) + 0.5 * Math.hypot(j.alongX, j.alongY));
  }
  scratch.shearX = shearX;
  scratch.shearY = shearY;
  scratch.depth = depth;
  scratch.inverseX = inverseX;
  scratch.inverseY = inverseY;
  scratch.pressure = pressure;
  return scratch;
}
// Pin the rim. The parabolic compensation mode approximates uniform
// gas pressure on a tensioned disk with a fixed boundary.
const support = Float32Array.from({ length: N * N }, (_, i) =>
  Math.max(
    0,
    1 -
      4 *
        (((i % N) / (N - 1) - 0.5) ** 2 +
          (Math.floor(i / N) / (N - 1) - 0.5) ** 2),
  ),
);
const area = support.reduce((a, b) => a + b, 0);
let time = 0,
  dx = 0,
  dy = 0,
  water = 1.5;
export function reset() {
  time = dx = dy = 0;
  water = 1.5;
  jets.length = 0;
  motion.reset();
  for (const p of particles) p.shiftX = p.shiftY = p.lift = 0;
}
// The transverse log-index derivative drives the paraxial rays.
const index = new Float32Array(N * N),
  data = new Float32Array(N * N * 2);
export function update(dt: number) {
  const background = opticalDepth();
  time += dt;
  // micrometres, effective drainage speed relative to the cup diameter
  const evaporation = 0.006 * (1 - state.humidity / 100);
  water = 1 + (water - 1) * Math.exp(-2 * evaporation * dt);
  const gx = -Math.sin(state.angle),
    gy = Math.cos(state.angle);
  const drain =
    (1000 * 9.81 * (water * 1e-6) ** 2) / (3 * viscosity * lengthUM * 1e-6);
  const scale = lengthUM / 20000;
  dx += gx * dt * drain;
  dy += gy * dt * drain;
  stepWind(dt);
  motion.step(
    dt,
    state.drafts > 0 ? [...jets, ...drafts(time, state.drafts)] : jets,
    gx * drain,
    gy * drain,
  );
  deformed = jets.length > 0;
  let displaced = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1),
        y = j / (N - 1),
        cell = j * N + i;
      const wind = flow(x, y);
      const edge = Math.min(1, support[cell] * 3);
      const pin = edge * edge * (3 - 2 * edge);
      displaced += heightField[cell] = wind.depth * pin;
      shape[cell * 4 + 2] = wind.inverseX * pin;
      shape[cell * 4 + 3] = wind.inverseY * pin;
      const a =
        (x - dx - motion.shiftX(x, y)) * scale +
        0.016 * Math.sin(y * scale * 13 + time * 0.21);
      const b =
        (y - dy - motion.shiftY(x, y)) * scale +
        0.012 * Math.cos(x * scale * 17 + time * 0.17);
      const variation = field(a * 21, b * 21) + 0.5 * field(a * 46, b * 46);
      const h = Math.max(
        0.28,
        water * (1 + 0.13 * ((x - 0.5) * gx + (y - 0.5) * gy)) +
          0.22 * variation * state.variation -
          0.09 * wind.pressure * pin,
      );
      thickness[j * N + i] = h;
      const surfactant = (0.02 * 1.5) / h;
      index[j * N + i] = Math.log(
        Math.max(
          1.03,
          1.333 +
            0.08 * surfactant -
            0.48 * ((state.wavelength * 0.001) / h) ** 2,
        ),
      );
      data[2 * (j * N + i) + 1] = support[cell] > 0 ? background : 0;
    }
  if (deformed) {
    const mean = displaced / area;
    for (let i = 0; i < N * N; i++) {
      const lift = mean * support[i];
      heightField[i] -= lift;
      shape[4 * i + 2] -= (lift * ((i % N) / (N - 1) - 0.5)) / 0.55;
      shape[4 * i + 3] -= (lift * (Math.floor(i / N) / (N - 1) - 0.5)) / 0.55;
    }
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const p = j * N + i,
        l = i ? p - 1 : p,
        r = i < N - 1 ? p + 1 : p,
        t = j ? p - N : p,
        b = j < N - 1 ? p + N : p;
      const k = (N - 1) * 0.5;
      shape[p * 4] = (index[r] - index[l]) * k;
      data[2 * p] = (index[b] - index[t]) * k;
      // Curvature-dependent escape, separate from in-plane scattering.
      const curvature =
        (heightField[r] +
          heightField[l] +
          heightField[t] +
          heightField[b] -
          4 * heightField[p]) *
        (N - 1) ** 2;
      shape[4 * p + 1] = support[p] > 0.012 ? 0.008 * curvature ** 2 : 0;
    }
  const lambda = state.wavelength * 0.001;
  count = 0;
  for (const p of particles) {
    const visible = p.rank < (p.bubble ? state.bubbles : state.dust);
    if (!visible && !motion.active && !deformed && !p.lift) continue;
    const mobility = p.bubble ? 0.92 : 1;
    const px0 = wrap(p.x + dx * mobility + p.shiftX),
      py0 = wrap(p.y + dy * mobility + p.shiftY);
    const wind = flow(px0, py0);
    const localH = thicknessAt(px0, py0);
    const shear = p.bubble
      ? shearSpeed(
          localH,
          Math.min(p.diameter, 0.9 * localH),
          p.depth,
          lengthUM,
        )
      : shearSpeed(localH, 0, 0, lengthUM);
    // Follow the liquid, using the actual bubble center in the shear profile.
    const du = dt * (motion.velocityX(px0, py0) + wind.shearX * shear);
    const dv = dt * (motion.velocityY(px0, py0) + wind.shearY * shear);
    p.shiftX = (p.shiftX + du) % 1;
    p.shiftY = (p.shiftY + dv) % 1;
    if (!p.bubble)
      p.lift += (wind.pressure * 0.18 - p.lift) * -Math.expm1(-dt / 0.24);
    if (!visible) continue;
    const px = px0 + du,
      py = py0 + dv;
    if ((px - 0.5) ** 2 + (py - 0.5) ** 2 >= 0.25) continue;
    const x = wrap(px) * (N - 1),
      y = wrap(py) * (N - 1);
    const u = x % 1,
      v = y % 1,
      k = 2 * ((y | 0) * N + (x | 0)) + 1;
    const j = (k - 1) / 2;
    const h = thicknessAt(x / (N - 1), y / (N - 1));
    // A spherical void must fit between the two interfaces.
    const d = p.bubble ? Math.min(p.diameter, 0.9 * h) : p.diameter;
    const medium = p.bubble ? 1.333 : 1;
    const ratio = (p.bubble ? 1 : 1.5) / medium;
    const size = (Math.PI * medium * d) / lambda;
    const contrast = ((ratio ** 2 - 1) / (ratio ** 2 + 2)) ** 2;
    const q = (8 / 3) * contrast * size ** 4;
    const area = ((Math.PI * d * d) / 4) * ((2 * q) / (2 + q));
    // Approximate 90-degree scattering into a camera normal to the film.
    const g = ((p.bubble ? 0.76 : 0.65) * size ** 2) / (4 + size ** 2);
    const phase = (1 - g * g) / (1 + g * g) ** 1.5;
    const neff = Math.exp(index[j]);
    const kappa = (2 * Math.PI * Math.sqrt(neff * neff - 1)) / lambda;
    const gap = 0.09 * p.depth + p.lift;
    const z = (p.depth - 0.5) * (h - d);
    const overlap = p.bubble
      ? Math.cos((Math.PI * z) / h) ** 2
      : Math.exp(-2 * kappa * gap);
    const offset = count++ * 4;
    points[offset] = x / (N - 1);
    points[offset + 1] = y / (N - 1);
    const integrated = (area * overlap * lengthUM) / h;
    points[offset + 2] = integrated * phase;
    // Keep extinction and in-plane rescattering in the transport grid.
    const scattering = integrated / (lengthUM / (N - 1)) ** 2;
    data[k] += scattering * (1 - u) * (1 - v);
    data[k + 2] += scattering * u * (1 - v);
    data[k + 2 * N] += scattering * (1 - u) * v;
    data[k + 2 * N + 2] += scattering * u * v;
  }
  return data;
}
export function color() {
  const stops = [
    [400, 0.48, 0.03, 1],
    [445, 0.28, 0.14, 1],
    [470, 0.02, 0.44, 1],
    [490, 0, 1, 0.94],
    [530, 0.08, 1, 0.17],
    [575, 1, 0.85, 0.04],
    [610, 1, 0.2, 0.02],
    [700, 1, 0.012, 0.03],
  ];
  const l = state.wavelength,
    i = stops.findIndex((s) => s[0] >= l),
    a = stops[Math.max(0, i - 1)],
    b = stops[i];
  return a
    .slice(1)
    .map((v, j) => v + ((b[j + 1] - v) * (l - a[0])) / (b[0] - a[0] || 1));
}
