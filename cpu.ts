import { directPhase, observation, survival } from "./scattering";
import { observerY, view } from "./camera";
import {
  state,
  N,
  opticalDepth,
  spotRadius,
  lengthUM,
  halfAngle,
  shape,
  deformed,
  color,
  points,
  count,
} from "./film";
export function cpu(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const w = 896,
    h = w;
  const screen = document.createElement("canvas");
  screen.width = w;
  screen.height = h;
  const out = screen.getContext("2d")!;
  const frame = out.createImageData(w, h),
    light = new Float32Array(w * h),
    observed = new Float32Array(w * h);
  let previousWavelength = 0;
  const lut = new Uint32Array(65536);
  return (data: Float32Array) => {
    light.fill(0);
    observed.fill(0);
    const eye = observation(observerY(innerWidth, innerHeight));
    const modes = Float32Array.from({ length: Math.ceil(w * 1.5) }, (_, i) =>
      survival(i / w),
    );
    const rays = 2400,
      angle = halfAngle();
    for (let r = 0; r < rays; r++) {
      const t = ((r + 0.5) * 2) / rays - 1;
      const offset = ((((r * 149) % 2400) + 0.5) / 2400 - 0.5) * 0.012;
      let x = w * (0.5 + 0.497 * Math.cos(0.37) + Math.sin(0.37) * offset),
        y = h * (0.5 - 0.497 * Math.sin(0.37) + Math.cos(0.37) * offset),
        vx = -Math.cos(t * angle - 0.37),
        vy = -Math.sin(t * angle - 0.37),
        flux = (h / rays) * Math.exp(-2.35 * t * t);
      pathLoop: for (let step = 0; step < w * 1.5; step += 3) {
        const a = (x * (N - 1)) / w,
          b = (y * (N - 1)) / h,
          u = a - (a | 0),
          v = b - (b | 0);
        const p = (a | 0) + (b | 0) * N;
        const gx = sample(shape, 4 * p, 4, u, v),
          gy = sample(data, p * 2, 2, u, v);
        const m =
          sample(data, p * 2 + 1, 2, u, v) + sample(shape, p * 4 + 1, 4, u, v);
        const dot = vx * gx + vy * gy;
        vx += ((gx - dot * vx) * 3) / w;
        vy += ((gy - dot * vy) * 3) / w;
        const norm = 1 / Math.sqrt(vx * vx + vy * vy);
        vx *= norm;
        vy *= norm;
        flux *= Math.exp((-m * 3) / w);
        const high = modes[step];
        const signal = flux * directPhase(eye, vy, high);
        const total = flux * (1 - eye.fraction + high);
        for (let sub = 0; sub < 3; sub++) {
          const i = (x | 0) + (y | 0) * w,
            fx = x - (x | 0),
            fy = y - (y | 0);
          const a = (1 - fx) * (1 - fy),
            b = fx * (1 - fy),
            c = (1 - fx) * fy,
            d = fx * fy;
          light[i] += total * a;
          light[i + 1] += total * b;
          light[i + w] += total * c;
          light[i + w + 1] += total * d;
          observed[i] += signal * a;
          observed[i + 1] += signal * b;
          observed[i + w] += signal * c;
          observed[i + w + 1] += signal * d;
          x += vx;
          y += vy;
          if (
            (x - w / 2) ** 2 + (y - h / 2) ** 2 >= (w * w) / 4 ||
            x >= w - 1 ||
            y >= h - 1
          )
            break pathLoop;
        }
      }
    }
    bounce(data, light, w, h, observed, eye.diffuse);
    scatter(light, w, h, observed);
    const signalImage = project(light, w);
    if (previousWavelength !== state.wavelength) {
      previousWavelength = state.wavelength;
      const rgb = color();
      // Piecewise log exposure lookup is applied only after linear accumulation.
      for (let i = 0; i < lut.length; i++) {
        const e = Math.max(0, 2 ** (i / 4096 - 10) - 0.001);
        const channel = (c: number) => {
          const v = 1 - Math.exp(-c * e);
          return Math.round(
            255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
          );
        };
        lut[i] =
          0xff000000 |
          (channel(rgb[2]) << 16) |
          (channel(rgb[1]) << 8) |
          channel(rgb[0]);
      }
    }
    const pixels = new Uint32Array(frame.data.buffer);
    const gain = state.power;
    for (let i = 0; i < light.length; i++) {
      const signal = signalImage[i] * gain;
      pixels[i] =
        lut[
          signal <= 0.001
            ? 0
            : Math.min(65535, Math.floor((10 + Math.log2(signal)) * 4096))
        ];
    }
    out.putImageData(frame, 0, 0);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    const dx = canvas.width / view.w,
      dy = canvas.height / view.h;
    ctx.beginPath();
    ctx.ellipse(
      (0.5 - view.x) * dx,
      (0.5 - view.y) * dy,
      dx / 2,
      dy / 2,
      0,
      0,
      2 * Math.PI,
    );
    ctx.clip();
    ctx.drawImage(
      screen,
      view.x * w,
      view.y * h,
      view.w * w,
      view.h * h,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    ctx.restore();
  };
}

function sample(
  buf: Float32Array,
  k: number,
  stride: number,
  u: number,
  v: number,
) {
  const j = k + stride * N;
  return (
    (buf[k] * (1 - u) + buf[k + stride] * u) * (1 - v) +
    (buf[j] * (1 - u) + buf[j + stride] * u) * v
  );
}
// Low-cost single scattering for CPU: 8 discrete ordinates on a coarse grid.
const M = 64;
const source = new Float32Array(M * M),
  tau = new Float32Array(M * M),
  incoming = new Float32Array(M * M),
  path = new Float32Array(M * M);
function bounce(
  data: Float32Array,
  light: Float32Array,
  w: number,
  h: number,
  observed: Float32Array,
  diffuse: number,
) {
  source.fill(0);
  incoming.fill(0);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * M) / h) * M;
    for (let x = 0; x < w; x++)
      source[row + Math.floor((x * M) / w)] += light[y * w + x];
  }
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const cell =
        Math.floor(((j + 0.5) * N) / M) * N + Math.floor(((i + 0.5) * N) / M);
      const m = data[cell * 2 + 1],
        total = m + shape[cell * 4 + 1];
      tau[j * M + i] = total / M;
      source[j * M + i] *=
        ((m / Math.max(1e-8, total)) *
          ((M * M) / (w * h)) *
          Math.sqrt(1 - 1 / 1.333 ** 2)) /
        8;
    }
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const distance = Math.hypot(dx, dy);
      for (let j = 0; j < M; j++)
        for (let i = 0; i < M; i++) {
          const x = dx < 0 ? M - 1 - i : i,
            y = dy < 0 ? M - 1 - j : j,
            k = y * M + x;
          if (((x + 0.5) / M - 0.5) ** 2 + ((y + 0.5) / M - 0.5) ** 2 >= 0.25) {
            path[k] = 0;
            continue;
          }
          const prev =
            x - dx < 0 || x - dx >= M || y - dy < 0 || y - dy >= M
              ? 0
              : path[k - dx - M * dy];
          incoming[k] += prev;
          const t = Math.exp(-tau[k] * distance);
          path[k] = prev * t + source[k] * (1 - t);
        }
    }
  for (let y = 0; y < h; y++) {
    const b = Math.max(0, Math.min(M - 1.001, ((y + 0.5) * M) / h - 0.5)),
      j = Math.floor(b) * M,
      v = b - (b | 0);
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, Math.min(M - 1.001, ((x + 0.5) * M) / w - 0.5)),
        k = j + Math.floor(a),
        u = a - (a | 0);
      const indirect =
        (incoming[k] * (1 - u) + incoming[k + 1] * u) * (1 - v) +
        (incoming[k + M] * (1 - u) + incoming[k + M + 1] * u) * v;
      light[y * w + x] += indirect;
      observed[y * w + x] += indirect * diffuse;
    }
  }
}

// Gather before splatting so a bright point never illuminates later points.
const energy = new Float32Array(points.length / 4);
function scatter(
  light: Float32Array,
  w: number,
  h: number,
  observed: Float32Array,
) {
  const radius = spotRadius(w, h);
  const pixelArea = lengthUM ** 2 / (w * h);
  const reach = Math.ceil(4 * radius);
  for (let n = 0; n < count; n++) {
    const p = n * 4,
      x = points[p] * w,
      y = points[p + 1] * h;
    const i = Math.floor(x) + Math.floor(y) * w;
    const u = x - (x | 0),
      v = y - (y | 0);
    if (x >= w - 1 || y >= h - 1) {
      energy[n] = 0;
      continue;
    }
    const local =
      (light[i] * (1 - u) + light[i + 1] * u) * (1 - v) +
      (light[i + w] * (1 - u) + light[i + w + 1] * u) * v;
    energy[n] =
      (local * points[p + 2]) / (pixelArea * 2 * Math.PI * radius ** 2);
  }
  const medium = opticalDepth();
  if (!deformed) {
    for (let i = 0; i < light.length; i++) light[i] = observed[i] * medium;
  } else
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const a = (i * (N - 1)) / w,
          b = (j * (N - 1)) / h;
        light[j * w + i] =
          observed[j * w + i] * medium +
          light[j * w + i] *
            sample(
              shape,
              4 * ((a | 0) + (b | 0) * N) + 1,
              4,
              a - (a | 0),
              b - (b | 0),
            );
      }
  for (let n = 0; n < count; n++) {
    if (energy[n] <= 0) continue;
    const x = points[n * 4] * w,
      y = points[n * 4 + 1] * h;
    for (
      let j = Math.max(0, Math.floor(y) - reach);
      j <= Math.min(h - 1, y + reach);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(x) - reach);
        i <= Math.min(w - 1, x + reach);
        i++
      ) {
        const r = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (radius * radius);
        light[j * w + i] += energy[n] * Math.exp(-0.5 * r);
      }
  }
}

const warped = new Float32Array(896 ** 2);
function project(light: Float32Array, w: number) {
  if (!deformed) return light;
  for (let j = 0; j < w; j++)
    for (let i = 0; i < w; i++) {
      const a = (i * (N - 1)) / w,
        b = (j * (N - 1)) / w,
        k = 4 * ((a | 0) + (b | 0) * N);
      const x = i + w * sample(shape, k + 2, 4, a - (a | 0), b - (b | 0)),
        y = j + w * sample(shape, k + 3, 4, a - (a | 0), b - (b | 0));
      const p = (x | 0) + (y | 0) * w,
        u = x - (x | 0),
        v = y - (y | 0);
      warped[j * w + i] =
        x < 0 || y < 0 || x >= w - 1 || y >= w - 1
          ? 0
          : (light[p] * (1 - u) + light[p + 1] * u) * (1 - v) +
            (light[p + w] * (1 - u) + light[p + w + 1] * u) * v;
    }
  return warped;
}
