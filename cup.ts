import { view, frame } from "./camera";
import { state, color } from "./film";

const svg = document.getElementById("cup")!;
const ring = (r: number, w: number, opacity: number, paint = "currentColor") =>
  `<circle r="${r}" stroke="${paint}" stroke-width="${w}" opacity="${opacity}"/>`;
// A rolled transparent lip. Separate the distant rim light, local coupling
// and diffuse colour from the metal housing so only laser light follows power.
svg.innerHTML = `<defs>
<linearGradient id="steel" x2="0" y2="1">
${["030404", "24262a", "0c0e10", "282a2c", "494c50", "25272b", "111214", "070809", "030304", "191a1d", "030304"].map((c, i) => `<stop offset="${i / 10}" stop-color="#${c}"/>`).join("")}
</linearGradient>
<linearGradient id="glint" x1="0" y1="1" x2="1" y2="0">
${[0.15, 0.72, 0.04, 0.32, 0.06, 0.02, 0.08, 0.5, 0.04, 0.2, 0.9].map((o, i) => `<stop offset="${i / 10}" stop-color="currentColor" stop-opacity="${o}"/>`).join("")}
</linearGradient>
<radialGradient id="coupling">
${[
  [0, 1],
  [0.06, 0.97],
  [0.14, 0.57],
  [0.32, 0.2],
  [0.58, 0.065],
  [1, 0],
]
  .map(
    ([r, o]) =>
      `<stop offset="${r}" stop-color="currentColor" stop-opacity="${o}"/>`,
  )
  .join("")}
</radialGradient>
</defs>
<g id="apparatus">
<g transform="rotate(-21.19944)">
<g fill="url(#steel)">
<rect x="570" y="-42" width="1410" height="84" rx="9"/>
<rect x="553" y="-36" width="64" height="72" rx="6"/>
<rect x="604" y="-44" width="92" height="88" rx="8"/>
<rect x="708" y="-43" width="18" height="86" rx="3"/>
<rect x="828" y="-44" width="340" height="88" rx="8"/>
${Array.from({ length: 11 }, (_, i) => `<rect x="${609 + i * 8}" y="-43" width="5" height="86" rx="2" fill="#0009"/>`).join("")}
${Array.from({ length: 40 }, (_, i) => `<path d="M${835 + i * 8} -43q-12 38 0 86" stroke="#0006" stroke-width="4"/>`).join("")}
<ellipse cx="555" rx="7" ry="34" fill="#09090b" stroke="#5557"/>
</g></g>
${ring(507, 15, 0.34, "#16181b") + ring(514, 1.4, 0.4, "#37383c")}
<g id="litRim">
<g id="sidewall">${ring(502, 13, 0.045) + ring(506, 2, 0.25, "url(#glint)") + ring(498, 3, 0.16, "url(#glint)")}</g>
${ring(505, 29, 0.045, "url(#glint)") + ring(505, 16, 0.13, "url(#glint)") + ring(509, 8, 0.17, "url(#glint)") + ring(513, 2, 0.48, "url(#glint)") + ring(499, 3, 0.45, "url(#glint)") + ring(494, 1, 0.16) + ring(506, 2, 0.15) + ring(502, 1, 0.14)}
<g transform="rotate(-21.19944)">
${[0.78, 0.46, 0.29, 0.15, 0.07, 0.034].map((a, i) => `<path d="M${506 * Math.cos(a)} ${-506 * Math.sin(a)}A506 506 0 0 1 ${506 * Math.cos(a)} ${506 * Math.sin(a)}" stroke="currentColor" stroke-width="${15 - i}" opacity="${0.024 + i * 0.022}"/>`).join("")}
<ellipse cx="505" rx="85" ry="128" fill="url(#coupling)"/>
<ellipse cx="504" rx="20" ry="53" fill="url(#coupling)"/>
<path d="M497 0H555" stroke="currentColor" stroke-width="3"/>
<ellipse cx="555" rx="23" ry="49" fill="url(#coupling)"/>
<ellipse cx="504" rx="6" ry="11" fill="white"/>
<ellipse cx="555" rx="2" ry="5" fill="white"/>
</g></g></g>`;
const group = svg.querySelector("#apparatus")!,
  rim = svg.querySelector("#litRim")!,
  wall = svg.querySelector("#sidewall")!;
let start: number | undefined;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let opening = !reduced.matches;
export function replay() {
  start = undefined;
  opening = !reduced.matches;
}
export function finish() {
  if (!opening) return;
  opening = false;
  frame(innerWidth, innerHeight, 1, 0.5, 0.5, 0.5, 0.46);
  document.getElementById("scale")!.style.visibility = "";
}
let last = "";
export function projectCup(now: number) {
  const W = innerWidth,
    H = innerHeight;
  if (opening) {
    start ??= now;
    const t = Math.max(0, Math.min(1, (now - start - 1400) / 3000));
    const mix = t * t * (3 - 2 * t);
    frame(W, H, 1, 0.5, 0.5, 0.5, 0.46);
    const d =
      Math.min(Math.max(0.86 * W, 0.9 * H), Math.min(1.26 * W, 1.65 * H)) *
        (1 - mix) +
      (mix * W) / view.w;
    const h = d * Math.cos((1 - mix) * 0.91);
    const cx = W * (0.5 - (W < H ? 0.29 : 0.15) * (1 - mix));
    const cy = H * (0.445 + 0.145 * (1 - mix));
    view.x = 0.5 - cx / d;
    view.y = 0.5 - cy / h;
    view.w = W / d;
    view.h = H / h;
    document.getElementById("scale")!.style.visibility = "hidden";
    if (t === 1) finish();
  }
  const dx = W / view.w,
    dy = H / view.h;
  const transform = `translate(${dx * (0.5 - view.x)} ${dy * (0.5 - view.y)}) scale(${dx / 1000} ${dy / 1000})`;
  const key = transform + state.power + "-" + state.wavelength;
  if (last === key) return;
  last = key;
  group.setAttribute("transform", transform);
  wall.setAttribute(
    "transform",
    `translate(0 ${Math.sqrt(Math.max(0, (dx / dy) ** 2 - 1)) * 14})`,
  );
  svg.style.color =
    "rgb(" +
    color()
      .map((x) => Math.round(255 * x))
      .join(",") +
    ")";
  rim.setAttribute(
    "opacity",
    String(Math.min(1, Math.sqrt(state.power / 0.18))),
  );
}
