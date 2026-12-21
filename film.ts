export const N = 192;
export const state = {
  angle: 0,
  wavelength: 445,
  power: 1,
  variation: 1,
  humidity: 55,
  dust: 1,
  paused: false,
};
let seed = 467;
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
const particles = Array.from({ length: 1800 }, () => ({
  x: rand(),
  y: rand(),
  diameter: Math.min(
    4,
    0.32 *
      Math.exp(
        0.73 * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(6.283 * rand()),
      ),
  ),
}));
const wind: { x: number; y: number; u: number; v: number; age: number }[] = [];
export function blow(x: number, y: number, u: number, v: number) {
  const k = 0.04 / Math.max(0.035, Math.hypot(u, v));
  wind.push({ x, y, u: u * k, v: v * k, age: 0 });
  if (wind.length > 12) wind.shift();
}
let time = 0,
  dx = 0,
  dy = 0,
  water = 1.5;
export function reset() {
  time = dx = dy = 0;
  water = 1.5;
  wind.length = 0;
}
// The transverse log-index derivative drives the paraxial rays.
const index = new Float32Array(N * N),
  data = new Float32Array(N * N * 2);
export function update(dt: number) {
  time += dt;
  // micrometres, effective drainage speed relative to a 20 mm film
  const evaporation = 0.006 * (1 - state.humidity / 100);
  water = 1 + (water - 1) * Math.exp(-2 * evaporation * dt);
  const gx = -Math.sin(state.angle),
    gy = Math.cos(state.angle);
  const drain = ((1000 * 9.81 * (water * 1e-6) ** 2) / (3 * 0.0012 * 0.02)) * 9;
  dx += gx * dt * drain;
  dy += gy * dt * drain;
  for (const w of wind) w.age += dt;
  while (wind.length && wind[0].age > 5) wind.shift();
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N,
        y = j / N;
      let a = x - dx + 0.016 * Math.sin(y * 13 + time * 0.21),
        b = y - dy + 0.012 * Math.cos(x * 17 + time * 0.17);
      for (const w of wind) {
        const r = ((x - w.x) ** 2 + (y - w.y) ** 2) * 33;
        const f = (1 - Math.exp(-w.age * 9)) * Math.exp(-w.age * 1.1 - r);
        a -= w.u * f;
        b -= w.v * f;
      }
      const variation =
        field(a * 21, b * 21) +
        0.5 * field(a * 46, b * 46) +
        0.19 * field(a * 74, b * 74);
      const h = Math.max(
        0.28,
        water * (1 + 0.13 * ((x - 0.5) * gx + (y - 0.5) * gy)) +
          0.22 * variation * state.variation,
      );
      const surfactant = (0.02 * 1.5) / h;
      index[j * N + i] = Math.log(
        Math.max(
          1.03,
          1.333 +
            0.08 * surfactant -
            0.48 * ((state.wavelength * 0.001) / h) ** 2,
        ),
      );
      data[2 * (j * N + i) + 1] = h * 0.01;
    }
  for (let j = 1; j < N - 1; j++)
    for (let i = 0; i < N; i++) {
      const p = j * N + i;
      data[2 * p] = (index[p + N] - index[p - N]) * N * 0.5 * 11.6;
    }
  for (const p of particles) {
    let px = (p.x + dx) % 1,
      py = (p.y + dy) % 1;
    for (const w of wind) {
      const r = ((px - w.x) ** 2 + (py - w.y) ** 2) * 33;
      const f = (1 - Math.exp(-w.age * 9)) * Math.exp(-w.age * 1.1 - r);
      px += w.u * f;
      py += w.v * f;
    }
    const x = ((px + 2) % 1) * (N - 1),
      y = ((py + 2) % 1) * (N - 1);
    const u = x % 1,
      v = y % 1,
      k = 2 * ((y | 0) * N + (x | 0)) + 1;
    const s = (Math.PI * p.diameter) / (state.wavelength * 0.001);
    const scattering =
      state.dust * 0.24 * p.diameter ** 2 * Math.min(1, s ** 4);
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
