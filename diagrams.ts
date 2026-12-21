import { state, color, halfAngle } from "./film";
const repeat = (n: number, fn: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => fn(i)).join("");
function laser() {
  const c =
    "rgb(" +
    color()
      .map((x) => Math.round(x * 255))
      .join(",") +
    ")";
  const angle = halfAngle(),
    x = Math.cos(angle),
    y = Math.sin(angle);
  const end = (r: number, sign: number) => r * x + " " + r * y * sign;
  const b = Math.log2(1 + state.power / 2.5);
  return `<defs>
 <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#656780"/><stop offset=".22" stop-color="#35364a"/><stop offset=".7" stop-color="#191b28"/><stop offset="1" stop-color="#434459"/></linearGradient>
 <marker id="tip" orient="auto-start-reverse" markerWidth="6" markerHeight="6" refX="5" refY="3"><path d="M0 0L6 3 0 6Z" fill="white"/></marker>
 <linearGradient id="fan"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".15"/></linearGradient></defs>
 <rect x="11" y="65" width="68" height="28" rx="6" fill="url(#metal)" stroke="#8587a0"/>
 <rect x="76" y="68" width="14" height="22" rx="3" fill="url(#metal)" stroke="#8587a0"/>
 ${repeat(5, (i) => `<path d="M${53 + i * 4} 68v22" stroke="#131624"/>`)}
 <rect x="24" y="76" width="14" height="5" rx="2" fill="${state.power ? c : "#10111e"}"/>
 <g transform="translate(90 79)">
 <path d="M0 0L${end(310, -1)} A310 310 0 0 1 ${end(310, 1)}Z" fill="url(#fan)" opacity="${Math.min(0.98, b * 0.45)}"/>
 <g stroke="${c}" opacity="${Math.min(1, b)}">
 ${repeat(15, (i) => `<path d="M0 0H310" transform="rotate(${state.beamAngle * (i / 14 - 0.5)})" opacity="${i === 7 ? 1 : 0.32}" stroke-width="${0.4 + b * 0.35}"/>`)}
 <path d="M0 0h310" stroke-width="${2 + b * 2}" style="filter:blur(4px)"/>
 <circle r="${2 + b}" fill="white"/></g>
 <path d="M0 0L${end(310, -1)}M0 0L${end(310, 1)}" stroke="#d0cfec" stroke-dasharray="3 5" opacity=".6"/>
 ${angle ? `<path d="M${end(61, -1)} A61 61 0 0 1 ${end(61, 1)}" marker-start="url(#tip)" marker-end="url(#tip)" stroke="#fff" stroke-width="${Math.min(1.5, angle * 10)}"/>` : ""}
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
  const bend = amp * 0.55;
  const ray = `M4 80H68 Q118 ${80 - bend} 170 80 T283 80`;
  // Stable, separated samples. More particles never merge into a single strip.
  const dust = [
    79, 201, 24, 148, 274, 104, 54, 165, 236, 132, 264, 92, 41, 219, 186, 117,
    250, 67,
  ];
  const bubbles = [
    [47, 96],
    [188, 67],
    [123, 97],
    [256, 77],
    [76, 64],
    [165, 92],
    [93, 83],
    [219, 89],
    [26, 70],
    [138, 60],
    [260, 96],
    [65, 99],
    [155, 71],
    [208, 62],
    [35, 84],
    [111, 65],
    [247, 62],
    [193, 95],
    [74, 81],
    [175, 58],
    [112, 88],
    [230, 70],
  ];
  const dustCount = Math.ceil(state.dust * 9),
    bubbleCount = Math.ceil(state.bubbles * 11);
  return `<defs><linearGradient id="water" x2="0" y2="1"><stop stop-color="#5c97d8" stop-opacity=".31"/><stop offset=".5" stop-color="#438ed6" stop-opacity=".08"/><stop offset="1" stop-color="#6ad1ff" stop-opacity=".28"/></linearGradient></defs>
 <path d="${outline(48)} l0 62 ${repeat(60, (i) => "L" + (307 - i * 5) + " " + (110 + wave(307 - i * 5)))}Z" fill="url(#water)"/>
 <path d="${outline(48)} ${outline(110)}" stroke="#81d4f7"/>
 ${repeat(dustCount, (i) => {
   const x = dust[i];
   return `<path d="M-4 0l2-4 4-1 3 5Z" fill="#ffd299" transform="translate(${x} ${48 + wave(x)})"/>`;
 })}
 ${repeat(bubbleCount, (i) => {
   const [x, base] = bubbles[i],
     y = base + wave(x),
     r = i === 0 ? 4.6 : 1.4 + 3.6 * (((i * 13) % 7) / 6) ** 3;
   return `<circle cx="${x}" cy="${y}" r="${r}" stroke="#b1daff" fill="#101f35"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="1" fill="#fff"/>`;
 })}
 <path d="${ray}" stroke="#efe7ff" stroke-width="1.6"/>
 <path d="${ray}" stroke="#ae8aff" stroke-width="${state.turbidity * 2}" opacity="${1 - Math.exp(-state.turbidity * 0.3)}" style="filter:blur(3px)"/>
 ${repeat(Math.round(state.turbidity * 5), (i) => {
   const x = 68 + ((i * 43) % 210);
   return `<path d="M${x} ${80 - bend * 0.5 * Math.sin((Math.PI * (x - 68)) / 104)}l${4 + (i % 5)} ${(i % 2 ? 1 : -1) * (5 + (i % 13))}" stroke="#c8acff" opacity=".55"/>`;
 })}
 <g stroke="#8ba3b8">
 ${dustCount ? `<path d="M53 24H79V${42 + wave(79)}"/>` : ""}
 ${bubbleCount ? `<path d="M47 132V${100 + wave(47)}"/>` : ""}
 <path d="M235 24V${45 + wave(235)}"/></g>
 <text x="14" y="26" class="${dustCount ? "" : "inactive"}">ほこり</text><text x="14" y="146" class="${bubbleCount ? "" : "inactive"}">マイクロバブル</text>
 <text x="202" y="20">膜厚のゆらぎ</text>
 <g transform="translate(295,79) rotate(${(state.angle * 180) / Math.PI})" stroke="#71ede4">
 <path d="M0 -20V19" stroke-dasharray="4 4" style="animation:flow 2s linear infinite"/>
 <path d="M-5 14l5 6 5-6"/></g>
 <text x="265" y="144">重力</text>`;
}
function air() {
  const h = state.humidity;
  const fade = (threshold: number) =>
    Math.min(1, Math.max(0, (h - threshold + 3) / 6));
  const dry = 1 - fade(40),
    wet = fade(70);
  const gain = Math.log1p(state.strength);
  const gust = state.drafts;
  return `<g transform="translate(-40 16) scale(.79)">
 <g transform="translate(162 94)">
 <path d="M-74 0A74 74 0 0 1 74 0" stroke="#45495f" stroke-width="6"/>
 <path d="M-74 0A74 74 0 0 1 74 0" stroke="#94caff" stroke-width="6" pathLength="100" stroke-dasharray="${h} 100"/>
 ${repeat(51, (i) => `<path d="M-64 0h${i % 5 ? 4 : 12}" transform="rotate(${i * 3.6})" stroke="#a6afc7" stroke-width="${i % 5 ? 1 : 2.5}"/>`)}
 <path d="M-53 0L2 -3V3Z" fill="#fff" transform="rotate(${h * 1.8})"/><circle r="6" fill="#bfa5ff"/>
 </g>
 <g transform="translate(136 119)" stroke="#ffce80" opacity="${dry}" stroke-width="2">
 <circle cx="12" cy="-6" r="7" fill="#ffce80"/><path d="M0 28q16-10 32 0t21-2M32 23V-8m-8 7v6q0 5 8 5m9-15v8q0 4-9 4"/></g>
 <text x="162" y="130" text-anchor="middle" style="font-size:15px" opacity="${1 - dry - wet}">湿度</text>
 <g transform="translate(162 129)" stroke="#89cfff" stroke-width="2" opacity="${wet}">
 <path d="M-19 0A19 16 0 0 1 19 0q-5-5-10 0Q4-5 0 0Q-5-5-9 0Q-14-5-19 0Z" fill="#315680"/>
 <path d="M0 -19v3M0 0v13a4 4 0 0 1-8 0M-25 -14l-2 5M-16 -22l-2 5M15 -21l-2 4M25 -13l-2 6M-26 2l-2 5M25 2l-2 5"/></g></g>
 <g transform="translate(240 46)" stroke="#ad98ff" stroke-width="${1 + gain}" opacity="${state.strength ? 1 : 0.2}">
 <path d="M-35 -10H5a9 9 0 1 0-9-9M-45 0H30a9 9 0 1 0-9-9M-26 10H12a8 8 0 1 1-8 8" />
 </g><text x="240" y="85" text-anchor="middle">送風</text>
 <g stroke="#82dbff" stroke-width="1.7" opacity="${gust ? 0.85 : 0.2}">
 ${repeat(3, (i) => `<path d="M180 ${102 + i * 9} q15 ${-5 * gust},30 0t30 0t30 0t30 0" stroke-dasharray="11 5" style="${gust ? "animation:flow " + 1.4 / (0.3 + gust + i * 0.14) + "s linear infinite" : ""}"/>`)}
 </g><text x="240" y="144" text-anchor="middle">実験中の気流</text>`;
}
export const diagrams = { laser, film, air };
