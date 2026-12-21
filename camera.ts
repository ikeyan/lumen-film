// All coordinates in fractions of a fixed square film.
export const view = { x: 0, y: 0, w: 1, h: 1, zoom: 1 };
const limit = (x: number, max: number) => Math.max(0, Math.min(x, max));
export function frame(
  width: number,
  height: number,
  zoom: number,
  anchorX: number,
  anchorY: number,
  u: number,
  v: number,
) {
  view.zoom = Math.max(1, Math.min(6, zoom));
  const size = Math.max(width, height) * view.zoom;
  view.w = width / size;
  view.h = height / size;
  view.x = limit(anchorX - u * view.w, 1 - view.w);
  view.y = limit(anchorY - v * view.h, 1 - view.h);
}
export function ruler(width: number, mm: number) {
  const pixels = width / (view.w * mm);
  const target = Math.min(110, width * 0.21) / pixels;
  const base = 10 ** Math.floor(Math.log10(target));
  const d = base * (target / base >= 5 ? 5 : target / base >= 2 ? 2 : 1);
  return {
    length: pixels * d,
    label: d < 1 ? Math.round(d * 1000) + " µm" : d + " mm",
  };
}
