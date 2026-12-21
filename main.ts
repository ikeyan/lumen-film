import { state, update, reset, blow, color } from "./film";
import { gpu } from "./gpu";
import { cpu } from "./cpu";
const el = (id: string) => document.getElementById(id)!;
const icon = (d: string) =>
  '<svg viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
const arrow = icon("M12 3v18m-7-7 7 7 7-7");
const pause = icon("M8 5v14M16 5v14");
el("pause").innerHTML = pause;
el("full").innerHTML = icon("M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5");
el("restart").innerHTML = icon("M4 4v6h6M4 10a8 8 0 1 1 1 7");
el("settings").innerHTML = icon(
  "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
);
el("wind").innerHTML =
  icon("M3 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h8a3 3 0 1 1-3 3") +
  "風";
el("gravity").innerHTML = arrow + "重力";
let canvas = el("light") as HTMLCanvasElement;
const dust = el("dust") as HTMLCanvasElement;
let gravity = false,
  dirty = true,
  fast = false;
function mode(g: boolean) {
  gravity = g;
  el("gravity").classList.toggle("selected", g);
  el("wind").classList.toggle("selected", !g);
  el("hint").innerHTML = g
    ? arrow + "ドラッグして重力の向きを変更"
    : icon(
        "M9 13V5a1.6 1.6 0 0 1 3.2 0v6-2a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v3q0 6-6 6h-2q-3 0-5-3l-4-5q0-3 3-1l2 2",
      ) + "ドラッグして風を送る";
}
mode(false);
el("wind").onclick = () => mode(false);
el("gravity").onclick = () => mode(true);
const panel = document.querySelector("section")!;
el("settings").onclick = () => (panel.hidden = !panel.hidden);
el("close").onclick = () => (panel.hidden = true);
function toggle() {
  state.paused = !state.paused;
  el("pause").title = state.paused ? "再生" : "一時停止";
  el("pause").innerHTML = state.paused ? icon("M6 4v16l13-8Z") : pause;
  el("live").textContent = state.paused ? "PAUSED" : "LIVE";
  el("live").classList.toggle("off", state.paused);
}
el("pause").onclick = toggle;
el("full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
if (!document.fullscreenEnabled) el("full").style.display = "none";
document.onfullscreenchange = () =>
  (el("full").title = document.fullscreenElement ? "全画面を終了" : "全画面");
const inputs = document.querySelectorAll("input");
inputs.forEach((item, i) => {
  const change = () => {
    const key = (
      ["wavelength", "power", "variation", "dust", "humidity"] as const
    )[i];
    state[key] = +item.value / (i === 0 || i === 4 ? 1 : 100);
    item.previousElementSibling!.textContent =
      item.value + (i === 0 ? " nm" : " %");
    document.body.style.setProperty(
      "--tint",
      "rgba(" +
        color()
          .map((c) => c * 255)
          .join(",") +
        ",.48)",
    );
    dirty = true;
  };
  item.oninput = change;
  change();
});
function orient() {
  el("gravity").querySelector("svg")!.style.transform =
    "rotate(" + state.angle + "rad)";
  dirty = true;
}
el("restart").onclick = () => {
  inputs.forEach((item) => {
    item.value = item.defaultValue;
    item.dispatchEvent(new Event("input"));
  });
  if (state.paused) toggle();
  reset();
  mode(false);
  state.angle = 0;
  orient();
  panel.hidden = true;
};
let x = 0,
  y = 0;
const pointer = el("pointer");
function attach() {
  canvas.onpointerdown = (e) => {
    panel.hidden = true;
    canvas.setPointerCapture(e.pointerId);
    x = e.clientX;
    y = e.clientY;
    pointer.style.display = "grid";
    pointer.innerHTML = gravity ? arrow : "";
    if (state.paused) toggle();
    canvas.onpointermove!(e);
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const u = e.clientX - x,
      v = e.clientY - y;
    if (gravity) {
      if (Math.hypot(u, v) > 4) state.angle = Math.atan2(-u, v);
      orient();
      pointer.querySelector("svg")!.style.transform =
        "rotate(" + state.angle + "rad)";
    } else {
      pointer.style.rotate = "";
      blow(
        e.clientX / innerWidth,
        e.clientY / innerHeight,
        u / innerWidth,
        v / innerHeight,
      );
      x = e.clientX;
      y = e.clientY;
    }
    pointer.style.left = x + "px";
    pointer.style.top = y + "px";
  };
  canvas.onlostpointercapture = () => (pointer.style.display = "none");
}
attach();
function resize() {
  const scale = Math.min(
    fast ? 2 : 1.5,
    Math.sqrt((fast ? 3000000 : 1100000) / (innerWidth * innerHeight)),
  );
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
  dust.width = innerWidth;
  dust.height = innerHeight;
  const c = dust.getContext("2d")!;
  for (let i = 0; i < (innerWidth * innerHeight) / 1000; i++) {
    c.fillStyle = "rgba(185,185,245," + Math.random() ** 3 * 0.52 + ")";
    c.beginPath();
    c.arc(
      Math.random() * innerWidth,
      Math.random() * innerHeight,
      Math.random() ** 3 + 0.35,
      0,
      7,
    );
    c.fill();
  }
  dirty = true;
}
async function start() {
  let draw: (data: Float32Array<ArrayBuffer>) => void | Promise<void>;
  function fallback(error: unknown) {
    console.warn(error);
    const replacement = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(replacement);
    canvas = replacement;
    attach();
    fast = false;
    draw = cpu(canvas);
    document.querySelector("small")!.textContent = "CPU · 簡易散乱モデル";
    resize();
  }
  try {
    draw = await gpu(canvas);
    fast = true;
  } catch (error) {
    fallback(error);
  }
  document.querySelector("small")!.textContent = fast
    ? "WebGPU · Reciprocal HRC"
    : "CPU · 簡易散乱モデル";
  window.onresize = resize;
  resize();
  let last = performance.now();
  async function loop(now: number) {
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    if (dirty || !state.paused) {
      dirty = false;
      dust.style.opacity = String(state.dust);
      try {
        await draw(update(state.paused ? 0 : dt));
      } catch (error) {
        if (!fast) throw error;
        fallback(error);
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
start();
