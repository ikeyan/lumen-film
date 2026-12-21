import { state, color, beamSlope } from "./film";
const repeat = (n: number, fn: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => fn(i)).join("");
function laser() {
  const c =
    "rgb(" +
    color()
      .map((x) => Math.round(x * 255))
      .join(",") +
    ")";
  const slope = beamSlope(),
    length = Math.min(213, 69 / slope);
  const a = length * slope;
  const b = Math.log2(1 + state.power);
  return `<defs>
 <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#656780"/><stop offset=".22" stop-color="#35364a"/><stop offset=".7" stop-color="#191b28"/><stop offset="1" stop-color="#434459"/></linearGradient>
 <linearGradient id="fan"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".15"/></linearGradient></defs>
 <rect x="11" y="65" width="68" height="28" rx="6" fill="url(#metal)" stroke="#8587a0"/>
 <rect x="76" y="68" width="14" height="22" rx="3" fill="url(#metal)" stroke="#8587a0"/>
 ${repeat(5, (i) => `<path d="M${53 + i * 4} 68v22" stroke="#131624"/>`)}
 <rect x="24" y="76" width="14" height="5" rx="2" fill="${state.power ? c : "#10111e"}"/>
 <g transform="translate(90 79)">
 <path d="M0 0L${length} ${-a}V${a}Z" fill="url(#fan)" opacity="${Math.min(0.98, b * 0.45)}"/>
 <g stroke="${c}" opacity="${Math.min(1, b)}">
 ${repeat(11, (i) => `<path d="M0 0L${length} ${a * (i / 5 - 1)}" opacity="${i === 5 ? 1 : 0.28}" stroke-width="${0.5 + b * 0.4}"/>`)}
 <path d="M0 0h${length}" stroke-width="${2 + b * 2}" style="filter:blur(4px)"/>
 <circle r="${2 + b}" fill="white"/></g>
 <path d="M0 0L${length} ${-a}M0 0L${length} ${a}" stroke="#d0cfec" stroke-dasharray="3 5" opacity=".6"/>
 <path d="M60 ${-60 * slope} Q${60 + 60 * slope * slope} 0 60 ${60 * slope}" stroke="#fff"/>
 </g>
 <text x="12" y="51">レーザー</text><text x="174" y="72">${state.beamAngle}°</text>
 <text x="13" y="117">${state.wavelength} nm</text>`;
}
function film() {
  const amp = state.variation * 9;
  const wave = (x: number) => amp * Math.sin(x / 34);
  const outline = (y: number) =>
    "M12 " +
    (y + wave(12)) +
    repeat(60, (i) => ` L${17 + i * 5} ${y + wave(17 + i * 5)}`);
  const bend = state.refraction * 1.4;
  const ray = `M4 80H68 Q118 ${80 - bend} 170 80 T283 80`;
  const velocity = state.drainage;
  return `<defs><linearGradient id="water" x2="0" y2="1"><stop stop-color="#5c97d8" stop-opacity=".31"/><stop offset=".5" stop-color="#438ed6" stop-opacity=".08"/><stop offset="1" stop-color="#6ad1ff" stop-opacity=".28"/></linearGradient></defs>
 <path d="${outline(48)} l0 62 ${repeat(60, (i) => "L" + (307 - i * 5) + " " + (110 + wave(307 - i * 5)))}Z" fill="url(#water)"/>
 <path d="${outline(48)} ${outline(110)}" stroke="#81d4f7"/>
 ${repeat(Math.ceil(state.dust * 9), (i) => {
   const x = 79 + ((i * 71) % 215);
   return `<path d="M-4 0l2-4 4-1 3 5Z" fill="#ffd299" transform="translate(${x} ${48 + wave(x)})"/>`;
 })}
 ${repeat(Math.round(state.bubbles * 11), (i) => {
   const x = 31 + ((i * 97) % 234),
     y = 64 + wave(x) + ((i * 17) % 34),
     r = 2 + (i % 4);
   return `<circle cx="${x}" cy="${y}" r="${r}" stroke="#b1daff" fill="#101f35"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="1" fill="#fff"/>`;
 })}
 <path d="${ray}" stroke="#efe7ff" stroke-width="1.6"/>
 <path d="${ray}" stroke="#ae8aff" stroke-width="${state.turbidity * 2}" opacity="${1 - Math.exp(-state.turbidity * 0.3)}" style="filter:blur(3px)"/>
 ${repeat(Math.round(state.turbidity * 5), (i) => {
   const x = 68 + ((i * 43) % 210);
   return `<path d="M${x} ${80 - bend * 0.5 * Math.sin((Math.PI * (x - 68)) / 104)}l${4 + (i % 5)} ${(i % 2 ? 1 : -1) * (5 + (i % 13))}" stroke="#c8acff" opacity=".55"/>`;
 })}
 <g stroke="#8ba3b8"><path d="M53 24H79V${42 + wave(79)}M67 132V116L31 ${state.bubbles ? 69 + wave(31) : 112 + wave(31)}M235 24V${45 + wave(235)}"/></g>
 <text x="14" y="26" fill="#ffd299">ほこり</text><text x="14" y="146">マイクロバブル</text>
 <text x="202" y="20">膜厚のゆらぎ</text>
 <g transform="translate(295,79) rotate(${(state.angle * 180) / Math.PI})" stroke="#71ede4" opacity="${velocity ? 1 : 0.32}">
 <path d="M0 -20V19" stroke-dasharray="4 4" style="animation:flow ${4 / (velocity || 1)}s linear infinite;animation-play-state:${velocity ? "running" : "paused"}"/>
 <path d="M-5 14l5 6 5-6"/></g>
 <text x="265" y="144" fill="#71ede4">排液</text>`;
}
function air() {
  const h = state.humidity;
  return `<g transform="translate(160 95)">
 <path d="M-62 0A62 62 0 0 1 62 0" stroke="#45495f" stroke-width="6"/>
 <path d="M-62 0A62 62 0 0 1 62 0" stroke="#94caff" stroke-width="6" pathLength="100" stroke-dasharray="${h} 100"/>
 ${repeat(21, (i) => `<path d="M-53 0h${i % 5 ? 4 : 10}" transform="rotate(${i * 9})" stroke="#a6afc7"/>`)}
 <path d="M-49 0L2 -3V3Z" fill="#fff" transform="rotate(${h * 1.8})"/><circle r="6" fill="#bfa5ff"/>
 </g><text x="160" y="121" text-anchor="middle" style="font: bold 17px monospace">${h}%</text>
 <text x="160" y="143" text-anchor="middle">空気の湿度</text>
 <g transform="translate(15 69)" stroke="#ffce80" opacity="${0.18 + 0.82 * (1 - h / 100)}" stroke-width="2">
 <circle cx="12" cy="-6" r="7" fill="#ffce80"/><path d="M0 28q16-10 32 0t21-2M32 23V-8m-8 7v6q0 5 8 5m9-15v8q0 4-9 4"/></g>
 <g transform="translate(257 66)" stroke="#89cfff" stroke-width="2" opacity="${0.18 + (0.82 * h) / 100}">
 <path d="M9 15a9 9 0 1 1 1-18 14 14 0 0 1 27 2 8 8 0 0 1 0 16Z" fill="#315680"/>
 ${repeat(Math.ceil(h / 20), (i) => `<path d="M${10 + i * 7} 22l-3 ${6 + (i % 2) * 6}"/>`)}
 </g>`;
}
export const diagrams = { laser, film, air };
