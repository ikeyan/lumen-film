// All positions and planar velocities are normalized by the film width.
const cells = 95,
  side = cells + 1;
const grid = () => new Float32Array(side * side);
export const viscosity = 0.0012;
const density = 1000;

type Forcing = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  alongX: number;
  alongY: number;
  normal: number;
  held: boolean;
  age: number;
};

function sample(field: Float32Array, x: number, y: number) {
  const a = Math.max(0, Math.min(cells - 1e-6, x * cells));
  const b = Math.max(0, Math.min(cells - 1e-6, y * cells));
  const p = Math.floor(a) + Math.floor(b) * side;
  const u = a - Math.floor(a),
    v = b - Math.floor(b);
  return (
    (field[p] * (1 - u) + field[p + 1] * u) * (1 - v) +
    (field[p + side] * (1 - u) + field[p + side + 1] * u) * v
  );
}

// Thin-layer shear profile with stress on the front and zero rear stress.
// depth = 0 at the windward limit of the bubble center. Average over
// the bubble volume, subtract the film mean, then convert to widths/s.
export function shearSpeed(
  h: number,
  d: number,
  depth: number,
  widthUM: number,
) {
  const fraction = Math.min(1, d / h);
  const fromBack = 0.5 + (0.5 - depth) * (1 - fraction);
  const profile = fromBack * fromBack + (fraction * fraction) / 20 - 1 / 3;
  return (0.2 * h * profile) / (2 * viscosity * widthUM);
}

export class FilmMotion {
  private psi = grid();
  private next = grid();
  private force = grid();
  private u = grid();
  private v = grid();
  private offsetX = grid();
  private offsetY = grid();
  private workX = grid();
  private workY = grid();
  private running = false;
  private mixed = false;
  private diffusion: number;
  constructor(widthUM: number) {
    this.diffusion = (viscosity / density) * (cells / (widthUM * 1e-6)) ** 2;
  }
  reset() {
    for (const arr of [
      this.psi,
      this.next,
      this.u,
      this.v,
      this.offsetX,
      this.offsetY,
      this.workX,
      this.workY,
    ])
      arr.fill(0);
    this.running = this.mixed = false;
  }
  // The stream function gives a divergence-free depth-averaged flow.
  // A tilted jet drives a return flow on both sides. A perpendicular
  // jet generates weaker asymmetric eddies around the stagnation point.
  step(dt: number, jets: Forcing[], gx: number, gy: number) {
    if (dt <= 0) return;
    const active = jets.filter((j) => j.held);
    if (active.length) this.running = this.mixed = true;
    if (!this.mixed) return;
    if (this.running) {
      this.force.fill(0);
      for (const jet of active) {
        for (let j = 1; j < cells; j++)
          for (let i = 1; i < cells; i++) {
            const x = i / cells,
              y = j / cells,
              rx = (x - jet.x) / jet.sx,
              ry = (y - jet.y) / jet.sy;
            const weight = Math.exp(-0.5 * (rx * rx + ry * ry));
            const taper = Math.min(
              1,
              Math.max(0, 0.5 - Math.hypot(x - 0.5, y - 0.5)) * 12,
            );
            const tangent = ry * jet.alongX - rx * jet.alongY;
            const eddies =
              jet.normal *
              (0.35 * rx * ry + 0.12 * Math.sin(2.8 * jet.age + 2 * rx));
            this.force[j * side + i] +=
              0.21 * jet.sx * jet.sy * weight * taper * (tangent + eddies);
          }
      }
      // Viscous spreading and drag continue even when the force is zero.
      const steps = Math.ceil((dt * this.diffusion) / 0.22),
        h = dt / steps;
      for (let n = 0; n < steps; n++) {
        const src = this.psi;
        for (let j = 1; j < cells; j++)
          for (let i = 1; i < cells; i++) {
            const k = i + j * side;
            if ((i / cells - 0.5) ** 2 + (j / cells - 0.5) ** 2 >= 0.25) {
              this.next[k] = 0;
              continue;
            }
            const lap =
              src[k - 1] +
              src[k + 1] +
              src[k - side] +
              src[k + side] -
              4 * src[k];
            this.next[k] =
              src[k] +
              h * (this.force[k] + this.diffusion * lap - src[k] / 1.4);
          }
        [this.psi, this.next] = [this.next, this.psi];
      }
      let peak = 0;
      const p = this.psi;
      for (let j = 1; j < cells; j++)
        for (let i = 1; i < cells; i++) {
          const k = i + j * side;
          this.u[k] = (p[k + side] - p[k - side]) * cells * 0.5;
          this.v[k] = (p[k - 1] - p[k + 1]) * cells * 0.5;
          peak = Math.max(peak, Math.abs(this.u[k]), Math.abs(this.v[k]));
        }
      if (!active.length && peak < 1e-6) {
        this.running = false;
        this.u.fill(0);
        this.v.fill(0);
        this.psi.fill(0);
      }
    }
    // Backtrace material coordinates, keeping displacements after flow stops.
    // Gravity is integrated separately in film.ts and also carries this map.
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const k = i + j * side;
        const du = this.u[k] * dt,
          dv = this.v[k] * dt;
        const x = i / cells - du - gx * dt,
          y = j / cells - dv - gy * dt;
        this.workX[k] = sample(this.offsetX, x, y) + du;
        this.workY[k] = sample(this.offsetY, x, y) + dv;
      }
    [this.offsetX, this.workX] = [this.workX, this.offsetX];
    [this.offsetY, this.workY] = [this.workY, this.offsetY];
  }
  get active() {
    return this.running;
  }
  shiftX(x: number, y: number) {
    return this.mixed ? sample(this.offsetX, x, y) : 0;
  }
  shiftY(x: number, y: number) {
    return this.mixed ? sample(this.offsetY, x, y) : 0;
  }
  velocityX(x: number, y: number) {
    return this.running ? sample(this.u, x, y) : 0;
  }
  velocityY(x: number, y: number) {
    return this.running ? sample(this.v, x, y) : 0;
  }
}
