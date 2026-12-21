import { state } from "./film";
import { diagrams } from "./diagrams";
type Tab = keyof typeof diagrams;
type Key = Exclude<keyof typeof state, "angle" | "paused">;
type Control = [Key, string, string, number, number, number, number, string];
const tabs: Record<Tab, Control[]> = {
  laser: [
    ["wavelength", "laserNm", "波長", 400, 700, 1, 532, "nm"],
    ["power", "power", "レーザーの明るさ", 0, 200, 1, 100, "%"],
    ["beamAngle", "beamAngle", "ビーム角", 0, 180, 0.1, 1, "°"],
  ],
  film: [
    ["variation", "variation", "膜厚のゆらぎ", 0, 300, 1, 100, "%"],
    ["turbidity", "turbidity", "散乱係数（532 nm）", 0, 10, 0.1, 2, "m⁻¹"],
    ["bubbles", "bubbles", "マイクロバブル", 0, 200, 1, 100, "%"],
    ["dust", "dustLevel", "ほこり", 0, 200, 1, 0, "%"],
  ],
  air: [
    ["humidity", "humidity", "相対湿度", 0, 100, 1, 55, "%"],
    ["drafts", "drafts", "実験中の気流", 0, 200, 1, 0, "%"],
  ],
};
export function initSettings(dirty: () => void) {
  const controls = document.querySelector("#controls")!;
  const image = document.querySelector("#diagram")!;
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-tab]");
  let tab: Tab = "laser";
  function draw() {
    image.innerHTML = `<svg viewBox="0 0 324 158" role="img" aria-label="${document.querySelector('[data-tab="' + tab + '"]')?.textContent}の模式図">${diagrams[tab]()}</svg>`;
  }
  function select(key: Tab) {
    tab = key;
    for (const button of buttons)
      button.setAttribute("aria-pressed", String(button.dataset.tab === key));
    for (const child of controls.children)
      (child as HTMLElement).hidden = child.id !== key;
    draw();
  }
  for (const button of buttons)
    button.onclick = () => select(button.dataset.tab as Tab);
  const quick = document.querySelector<HTMLInputElement>("#nm")!;
  for (const [name, list] of Object.entries(tabs)) {
    const group = document.createElement("div");
    group.id = name;
    controls.append(group);
    for (const [key, id, title, min, max, step, value, unit] of list) {
      const label = document.createElement("label");
      label.innerHTML = `<span>${title}</span><output></output><input type="range" aria-label="${title}" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}">`;
      group.append(label);
      const input = label.querySelector("input")!;
      const change = () => {
        const raw = input.valueAsNumber;
        // Keep the old upper limits when changing the reference levels.
        const v =
          key === "power" && raw > 100
            ? 100 * 51.2 ** ((raw - 100) / 100)
            : raw;
        const scale = key === "power" ? 2.5 : key === "variation" ? 0.6 : 1;
        state[key] = unit === "%" && key !== "humidity" ? scale * (v / 100) : v;
        const text =
          key === "drafts" && !v
            ? "オフ"
            : (key === "power" ? Math.round(v) : v) +
              (unit === "°" ? "" : " ") +
              unit;
        label.querySelector("output")!.textContent = text;
        input.setAttribute("aria-valuetext", text);
        input.style.setProperty(
          "--progress",
          (100 * (raw - min)) / (max - min) + "%",
        );
        if (key === "wavelength") {
          quick.value = input.value;
          quick.previousElementSibling!.textContent = text;
        }
        if (name === tab) draw();
        dirty();
      };
      input.oninput = change;
      if (key === "wavelength")
        quick.oninput = () => {
          input.value = quick.value;
          change();
        };
      change();
    }
  }
  const wind = document.createElement("div");
  wind.className = "strength";
  wind.innerHTML =
    '<label for="strength">送風の強さ</label><button type="button" aria-label="送風を弱く">−</button><input id="strength" type="number" min="0" step="any" inputmode="decimal" value="3"><span>倍</span><button type="button" aria-label="送風を強く">＋</button>';
  controls.querySelector("#air")!.append(wind);
  const strength = wind.querySelector("input")!;
  strength.oninput = () => {
    const value = strength.valueAsNumber;
    if (!Number.isFinite(value) || value < 0) return;
    state.strength = value;
    draw();
    dirty();
  };
  strength.onchange = () => {
    strength.value = String(state.strength);
  };
  wind.querySelectorAll("button").forEach(
    (button, i) =>
      (button.onclick = () => {
        const step =
          state.strength >= 10
            ? Math.pow(10, Math.floor(Math.log10(state.strength)) - 1)
            : 0.5;
        const next = Math.max(0, state.strength + (i ? step : -step));
        if (Number.isFinite(next)) {
          strength.value = String(next);
          strength.dispatchEvent(new Event("input"));
        }
      }),
  );
  select(tab);
  return {
    draw,
    reset() {
      for (const input of controls.querySelectorAll("input")) {
        input.value = input.defaultValue;
        input.dispatchEvent(new Event("input"));
      }
      select("laser");
    },
  };
}
