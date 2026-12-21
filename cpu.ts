import { N, state, color } from "./film";
export function cpu(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let frame: ImageData, light: Float32Array;
  const blur = document.createElement("canvas");
  const bloom = blur.getContext("2d")!;
  const lut = new Uint32Array(4096);
  return (data: Float32Array) => {
    const w = canvas.width,
      h = canvas.height;
    if (!frame || frame.width !== w || frame.height !== h) {
      blur.width = Math.ceil(w / 16);
      blur.height = Math.ceil(h / 16);
      frame = ctx.createImageData(w, h);
      light = new Float32Array(w * h);
    }
    light.fill(0);
    const rays = 2400;
    for (let r = 0; r < rays; r++) {
      const t = ((r + 0.5) * 2) / rays - 1;
      let y = 0.46 * h,
        v = (0.408 * t * h) / w,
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
        flux *= 1 - ((0.43 + m * 6) * 3) / w;
        const intensity = flux * (0.8 + (x / w) * 1.75) * (0.18 + 0.8 * m);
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
    const rgb = color();
    for (let i = 0; i < 4096; i++) {
      const e = (i / 256) * state.power;
      const channel = (c: number) =>
        Math.min(255, Math.floor(255 * (1 - Math.exp(-c * e - 0.051 * e * e))));
      lut[i] =
        0xff000000 |
        (channel(rgb[2]) << 16) |
        (channel(rgb[1]) << 8) |
        channel(rgb[0]);
    }
    const pixels = new Uint32Array(frame.data.buffer);
    for (let i = w; i < light.length - w; i++) {
      const e = 0.76 * light[i] + 0.12 * (light[i + w] + light[i - w]);
      pixels[i] =
        lut[
          Math.min(4095, (e * (241 + (Math.imul(i, 2654435761) >>> 26))) | 0)
        ];
    }
    ctx.putImageData(frame, 0, 0);
    bloom.imageSmoothingQuality = "high";
    bloom.drawImage(canvas, 0, 0, blur.width, blur.height);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.33;
    ctx.drawImage(blur, 0, 0, w, h);
    ctx.restore();
  };
}
