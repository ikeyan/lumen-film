import { lengthUM } from "./film.ts";
// Two representative inclinations of guided rays, parameterized by
// distance travelled in the film plane. Loss is per film diameter.
export const kappa = 13,
  highZ = 0.625,
  fraction = 0.8,
  loss = 80 * lengthUM * 1e-6;
export function survival(distance: number) {
  return fraction * Math.exp(-loss * distance);
}
// von Mises-Fisher, relative to an isotropic phase function.
const norm = (2 * kappa) / (1 - Math.exp(-2 * kappa));
export function phase(c: number) {
  return norm * Math.exp(kappa * (c - 1));
}
const tangent = Math.sqrt(1 - highZ ** 2);
export function observation(y: number) {
  const z = Math.sqrt(1 - y * y);
  let diffuse = 0;
  for (let i = 0; i < 32; i++)
    diffuse += phase(y * Math.cos((2 * Math.PI * i) / 32)) / 32;
  return { y, z, diffuse, fraction };
}
export function directPhase(
  eye: ReturnType<typeof observation>,
  vy: number,
  high: number,
) {
  const c = eye.y * vy,
    a = c * tangent,
    b = eye.z * highZ;
  return (1 - fraction) * phase(c) + 0.5 * high * (phase(a + b) + phase(a - b));
}
