// The Story Map pop-out keeps its own zoom. Uses the browser's real zoom, not an emulation.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startStudioServer } = require("./fixtures/studioServer.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const bookId = "222222222222222222222222";
const paragraph = text => [{ type: "paragraph", children: [{ text }] }];
const initial = {
  id: bookId, userId: "111111111111111111111111", name: "The Shape of Quiet",
  createdAt: "2026-11-01T12:00:00.000Z", updatedAt: "2026-11-01T12:00:00.000Z",
  isArchived: false, characters: [], themes: [], notes: [], plotlines: [],
  chapters: [{ id: "333333333333333333333333", bookId, type: "chapters", name: "The house by the sea", description: paragraph("A homecoming."), text: paragraph("Mara returned.") }],
};

for (const screenScale of [1, 1.25, 1.5])
  test(`the Story Map window zooms separately from the studio (screen at ${screenScale * 100}%)`, { timeout: 120000 }, async () => {
    const { server, base } = await startStudioServer(initial);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "roza-zoom-"));
    let context;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: process.env.PLAYWRIGHT_CHANNEL || "msedge", viewport: null,
        args: ["--window-size=1400,900", `--force-device-scale-factor=${screenScale}`],
      });
      const settings = await context.newPage();
      await settings.goto("chrome://settings/");
      const page = await context.newPage();
      const ratio = target => target.evaluate(() => devicePixelRatio);
      const setBrowserZoom = async zoom => {
        await settings.evaluate(value => new Promise(done => chrome.settingsPrivate.setDefaultZoom(value, done)), zoom);
        await page.waitForFunction(expected => Math.abs(devicePixelRatio - expected) < 0.02, zoom * screenScale);
      };
      const open = async () => (await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Open in new window", exact: true }).click(),
      ]))[0];
      // The size on the screen: CSS pixels on the page x the browser's pixel ratio.
      const textSize = async target => {
        await target.waitForTimeout(300);
        const height = await target.locator(".sm-panel").evaluate(panel => {
          const probe = panel.appendChild(Object.assign(document.createElement("div"), { style: "position:absolute;width:1px;height:100px" }));
          const size = probe.getBoundingClientRect().height;
          probe.remove();
          return size;
        });
        return height * await ratio(target) / screenScale;
      };
      const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 2, `${what}: ${actual}, expected ${expected}`);

      await page.goto(`${base}book-edit/${bookId}?workspace=story-map`);
      const popup = await open();
      await popup.locator(".sm-panel").waitFor();
      near(await textSize(popup), 100, "at first");

      for (const zoom of [1.25, 2, 0.67, 1.1]) {
        await setBrowserZoom(zoom);
        near(await ratio(popup), zoom * screenScale, "Chrome zooms both windows");
        near(await textSize(popup), 100, `studio at ${zoom}`);
        const fits = await popup.locator(".sm-popout").evaluate(el => el.getBoundingClientRect().height / innerHeight);
        assert.ok(Math.abs(fits - 1) < 0.02, `the panel fills the window: ${fits}`);
      }

      // Zoom keys and Ctrl + wheel change only this window.
      const studio = await ratio(page);
      await popup.keyboard.press("Control+=");
      await popup.keyboard.press("Control+=");
      near(await textSize(popup), 125, "two steps in");
      await popup.locator(".sm-panel").hover();
      await popup.keyboard.down("Control");
      await popup.mouse.wheel(0, -100);
      await popup.keyboard.up("Control");
      near(await textSize(popup), 150, "wheel");
      near(await ratio(page), studio, "the studio keeps its zoom");

      // It is remembered, also with another zoom in the studio.
      await popup.close();
      await setBrowserZoom(1.5);
      const again = await open();
      await again.locator(".sm-panel").waitFor();
      near(await textSize(again), 150, "opened again");
      await again.keyboard.press("Control+0");
      near(await textSize(again), 100, "reset");
    } finally {
      await context?.close();
      await server.close();
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  });
