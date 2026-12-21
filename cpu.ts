import {
  state,
  N,
  opticalDepth,
  spotRadius,
  lengthUM,
  beamSlope,
  color,
  points,
  count,
} from "./film";
export function cpu(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let frame: ImageData, light: Float32Array;
  let previousWavelength = 0;
  const lut = new Uint32Array(65536);
  return (data: Float32Array) => {
    const w = canvas.width,
      h = canvas.height;
    if (!frame || frame.width !== w || frame.height !== h) {
      frame = ctx.createImageData(w, h);
      light = new Float32Array(w * h);
    }
    light.fill(0);
    const rays = 2400,
      slope = beamSlope();
    for (let r = 0; r < rays; r++) {
      const t = ((r + 0.5) * 2) / rays - 1;
      let y = 0.46 * h,
        v = (slope * t * h) / w,
        flux = (h / rays) * Math.exp(-2.35 * t * t);
      for (let x = 0; x < w; x += 3) {
        const a = (x * (N - 1)) / w,
          b = (y * (N - 1)) / h,
          i = ((a | 0) + (b | 0) * N) * 2,
          u = a % 1,
          f = b % 1;
        const j = i + 2 * N;
        const m =
          (data[i + 1] * (1 - u) + data[i + 3] * u) * (1 - f) +
          (data[j + 1] * (1 - u) + data[j + 3] * u) * f;
        v +=
          ((3 * h) / (w * w)) *
          ((data[i] * (1 - u) + data[i + 2] * u) * (1 - f) +
            (data[j] * (1 - u) + data[j + 2] * u) * f);
        flux *= Math.exp((-m * 3) / w);
        const intensity = flux;
        for (let k = x; k < Math.min(w, x + 3); k++) {
          y += v;
          if (y < 0 || y >= h - 1) break;
          const p = k + (y | 0) * w;
          light[p] += intensity * (1 - (y % 1));
          light[p + w] += intensity * (y % 1);
        }
        if (y < 0 || y >= h - 1) break;
      }
    }
    bounce(data, light, w, h);
    scatter(light, w, h);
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
      const signal = light[i] * gain;
      pixels[i] =
        lut[
          signal <= 0.001
            ? 0
            : Math.min(65535, Math.floor((10 + Math.log2(signal)) * 4096))
        ];
    }
    ctx.putImageData(frame, 0, 0);
  };
}

// Low-cost single scattering for CPU: 8 discrete ordinates on a coarse grid.
const M = 64;
const source = new Float32Array(M * M),
  tau = new Float32Array(M * M),
  incoming = new Float32Array(M * M),
  path = new Float32Array(M * M);
function bounce(data: Float32Array, light: Float32Array, w: number, h: number) {
  source.fill(0);
  incoming.fill(0);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * M) / h) * M;
    for (let x = 0; x < w; x++)
      source[row + Math.floor((x * M) / w)] += light[y * w + x];
  }
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      tau[j * M + i] = data[2 * ((j * 3 + 1) * N + i * 3 + 1) + 1] / M;
      source[j * M + i] *=
        (((M * M) / (w * h)) * Math.sqrt(1 - 1 / 1.333 ** 2)) / 8;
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
      v = b % 1;
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, Math.min(M - 1.001, ((x + 0.5) * M) / w - 0.5)),
        k = j + Math.floor(a),
        u = a % 1;
      light[y * w + x] +=
        (incoming[k] * (1 - u) + incoming[k + 1] * u) * (1 - v) +
        (incoming[k + M] * (1 - u) + incoming[k + M + 1] * u) * v;
    }
  }
}

// Gather before splatting so a bright point never illuminates later points.
const energy = new Float32Array(points.length / 4);
function scatter(light: Float32Array, w: number, h: number) {
  const radius = spotRadius(w, h);
  const pixelArea = lengthUM ** 2 / (w * h);
  const reach = Math.ceil(4 * radius);
  for (let n = 0; n < count; n++) {
    const p = n * 4,
      x = points[p] * w,
      y = points[p + 1] * h;
    const i = Math.floor(x) + Math.floor(y) * w;
    const u = x % 1,
      v = y % 1;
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
  const medium = 0.75 * opticalDepth();
  for (let i = 0; i < light.length; i++) light[i] *= medium;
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
