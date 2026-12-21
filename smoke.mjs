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
  await page.goto("http://localhost/");
  await page.waitForFunction(
    () => document.querySelector("small").textContent.length > 0,
  );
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
    }
  }
  await swipe();
  assert.equal(await page.textContent("#live"), "LIVE");
  await page.tap("#gravity");
  await swipe();
  assert.match(
    await page.locator("#gravity svg").evaluate((s) => s.style.transform),
    /rotate\(-1/,
  );
  await page.locator("#nm").fill("532");
  assert.equal(await page.locator("output").first().textContent(), "532 nm");
  await page.tap("#settings");
  await page.locator("#humidity").fill("30");
  await page.tap("#close");
  await page.tap("#restart");
  assert.equal(await page.inputValue("#nm"), "445");
  assert.equal(await page.inputValue("#humidity"), "55");
  assert.equal(
    await page.getByText("風", { exact: true }).getAttribute("class"),
    "selected",
  );
  assert.deepEqual(errors, []);
  console.log("Touch, gravity, sliders, pause and reset passed");
} finally {
  await browser.close();
}
