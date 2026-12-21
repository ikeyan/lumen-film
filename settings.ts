import { state } from "./film";
import { diagrams } from "./diagrams";
type Tab = keyof typeof diagrams;
type Key = Exclude<keyof typeof state, "angle" | "paused">;
type Control = [Key, string, string, number, number, number, number, string];
const tabs: Record<Tab, Control[]> = {
  laser: [
    ["wavelength", "laserNm", "波長", 400, 700, 1, 532, "nm"],
    ["power", "power", "レーザーの明るさ", 0, 200, 1, 100, "%"],
    ["beamAngle", "beamAngle", "ビーム角（全角）", 0, 80, 0.1, 44.4, "°"],
  ],
  film: [
    ["variation", "variation", "膜厚のゆらぎ", 0, 180, 1, 100, "%"],
    ["turbidity", "turbidity", "散乱係数（532 nm）", 0, 10, 0.1, 2, "m⁻¹"],
    ["bubbles", "bubbles", "マイクロバブル", 0, 200, 1, 100, "%"],
    ["dust", "dustLevel", "ほこり", 0, 200, 1, 0, "%"],
    ["refraction", "refraction", "屈折勾配", 0, 20, 0.1, 11.6, "倍"],
    ["drainage", "drainage", "排液速度", 0, 20, 0.1, 9, "倍"],
  ],
  air: [["humidity", "humidity", "相対湿度", 0, 100, 1, 55, "%"]],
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
        // Preserve the former 200% × +6 EV maximum in one control.
        const v =
          key === "power" && raw > 100
            ? 100 * 2 ** (((raw - 100) * 7) / 100)
            : raw;
        state[key] = unit === "%" && key !== "humidity" ? v / 100 : v;
        const text =
          (key === "power" ? Math.round(v) : v) +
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
