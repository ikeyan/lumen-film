import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--disable-webgpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("http://localhost/", (route) =>
    route.fulfill({ path: "docs/index.html", contentType: "text/html" }),
  );
  // Record the first projection before the browser automation round trip.
  await page.addInitScript(() => {
    const first = new MutationObserver(() => {
      const g = document.querySelector("#apparatus[transform]");
      if (!g) return;
      const { a, d } = g.getCTM();
      window.firstProjectionRatio = d / a;
      first.disconnect();
    });
    first.observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["transform"],
    });
  });
  await page.goto("http://localhost/");
  await page.waitForFunction(
    () => document.querySelector("small").textContent.length > 0,
  );
  const projection = () =>
    page.locator("#apparatus").evaluate((g) => {
      const { a, d, e, f } = g.getCTM();
      return { ratio: d / a, x: e, y: f };
    });
  await page.waitForSelector("#apparatus[transform]");
  assert.ok(await page.evaluate(() => window.firstProjectionRatio < 0.8));
  await page.waitForFunction(
    () => document.querySelector("#scale").style.visibility === "",
  );
  const top = await projection();
  assert.equal(top.ratio, 1);
  assert.equal(top.x, 195);
  assert.equal(await page.inputValue("#beamAngle"), "1");
  for (const id of ["power", "variation"]) {
    assert.equal(await page.inputValue("#" + id), "100");
    assert.equal(
      await page.locator("label:has(#" + id + ") output").textContent(),
      "100 %",
    );
  }
  await page.tap("#pause");
  assert.equal(await page.textContent("#live"), "PAUSED");
  const session = await page.context().newCDPSession(page);
  async function swipe() {
    for (const [type, x, y] of [
      ["touchStart", 90, 330],
      ["touchMove", 160, 360],
      ["touchMove", 290, 390],
      ["touchEnd", 0, 0],
    ]) {
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x ? [{ x, y }] : [],
      });
      if (type === "touchMove") {
        assert.equal(
          await page.locator("#pointer").evaluate((p) => p.style.left),
          "90px",
        );
        assert.equal(
          await page.locator("#pointer").evaluate((p) => p.style.top),
          "330px",
        );
      }
    }
  }
  const beforeZoom = await page.textContent("#scale");
  for (const [type, d] of [
    ["touchStart", 25],
    ["touchMove", 135],
    ["touchEnd", 0],
  ]) {
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: d
        ? [
            { x: 195 - d, y: 355, id: 1 },
            { x: 195 + d, y: 355, id: 2 },
          ]
        : [],
    });
  }
  assert.notEqual(await page.textContent("#scale"), beforeZoom);
  assert.equal(await page.textContent("#live"), "PAUSED");
  await page.mouse.move(160, 355);
  await page.mouse.wheel(0, 2000);
  await page.waitForFunction(
    (v) => document.querySelector("#scale").textContent === v,
    beforeZoom,
  );
  await swipe();
  assert.equal(await page.textContent("#live"), "LIVE");
  await page.tap("#gravity");
  await swipe();
  assert.match(
    await page.locator("#gravity svg").evaluate((s) => s.style.transform),
    /rotate\(-1/,
  );
  await page.locator("#nm").fill("515");
  assert.equal(await page.locator("output").first().textContent(), "515 nm");
  await page.tap("#pause");
  await page.tap("#settings");
  const tab = async (name) => page.tap('[data-tab="' + name + '"]');
  assert.equal(
    await page.locator(".reference").getAttribute("href"),
    "https://www.youtube.com/watch?v=6aZ45RNHa6U",
  );
  const diagram = () => page.innerHTML("#diagram");
  assert.equal(await page.inputValue("#laserNm"), "515");
  assert.equal(await page.locator("#exposure").count(), 0);
  await page.locator("#laserNm").fill("525");
  assert.equal(await page.inputValue("#nm"), "525");
  const laser = await diagram();
  await page.locator("#beamAngle").fill("180");
  assert.notEqual(await diagram(), laser);
  await tab("film");
  assert.equal(await page.locator("#refraction,#drainage").count(), 0);
  assert.equal(await page.locator("#diagram .inactive").count(), 1);
  const fixed = await diagram();
  await tab("laser");
  await page.locator("#power").fill("50");
  await tab("film");
  assert.equal(await diagram(), fixed);
  await tab("laser");
  await page.locator("#power").fill("100");
  await tab("film");
  assert.equal(await page.locator("canvas").count(), 1);
  assert.equal(await page.textContent("#live"), "PAUSED");
  const snapshot = async () =>
    page.evaluate(async () => {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      return document.querySelector("canvas").toDataURL();
    });
  await page.locator("#dustLevel").fill("0");
  const bubbles = await snapshot();
  await page.locator("#bubbles").fill("0");
  const empty = await snapshot();
  assert.equal(await page.locator("#diagram .inactive").count(), 2);
  await page.locator("#dustLevel").fill("100");
  const dust = await snapshot();
  assert.equal(new Set([empty, bubbles, dust]).size, 3);
  await page.locator("#dustLevel").fill("0");
  assert.ok((await snapshot()) === empty);
  await page.locator("#turbidity").fill("0");
  const black = await snapshot();
  assert.ok(black !== empty);
  await page.locator("#bubbles").fill("100");
  assert.ok((await snapshot()) !== black);
  await tab("laser");
  await page.locator("#power").fill("0");
  assert.ok((await snapshot()) === black);
  await page.locator("#power").fill("100");
  await tab("film");
  await page.locator("#turbidity").fill("2");
  assert.ok((await snapshot()) === bubbles);
  await tab("air");
  const stillAir = await diagram();
  assert.equal(await page.inputValue("#drafts"), "0");
  await page.locator("#drafts").fill("100");
  assert.notEqual(await diagram(), stillAir);
  assert.equal(await page.getAttribute("#strength", "max"), null);
  await page.locator("#strength").fill("22.5");
  await page.tap('[aria-label="送風を強く"]');
  assert.ok(Number(await page.inputValue("#strength")) > 22.5);
  const air = await diagram();
  await page.locator("#humidity").fill("30");
  assert.notEqual(await diagram(), air);
  await page.tap("#close");
  await page.tap("#restart");
  assert.equal(await page.inputValue("#nm"), "532");
  assert.equal(await page.inputValue("#humidity"), "55");
  assert.equal(await page.inputValue("#strength"), "3");
  assert.equal(await page.inputValue("#drafts"), "0");
  assert.equal(await page.inputValue("#dustLevel"), "0");
  assert.equal(await page.inputValue("#bubbles"), "100");
  assert.equal(
    await page.getByText("風", { exact: true }).getAttribute("class"),
    "selected",
  );
  assert.deepEqual(errors, []);
  console.log("Touch, gravity, sliders, pause and reset passed");
} finally {
  await browser.close();
}
