// The desktop app opens the Story Map pop-out inside the app; every other link goes to the browser.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createWindowOpenHandler, isStudioPopout, panelBounds } = require("../desktop/storyMapWindow.cjs");

const origin = "https://roza.esheleyni.com";
const displays = [
  { workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
  { workArea: { x: 1920, y: 0, width: 1920, height: 1040 } },
];
const webPreferences = { session: {}, sandbox: true, contextIsolation: true, nodeIntegration: false, preload: "preload.cjs" };

function handler() {
  const external = [];
  const open = createWindowOpenHandler({ origin, webPreferences, getDisplays: () => displays, openInBrowser: url => external.push(url) });
  return { open, external };
}

test("the Story Map panel opens inside the app as a free window with the main window's settings", () => {
  const { open, external } = handler();
  const result = open({ url: `${origin}/story-map-panel/abc?owner=1`, features: "width=460,height=820,left=2100,top=40" });
  assert.equal(result.action, "allow");
  assert.deepEqual(external, []);
  const options = result.overrideBrowserWindowOptions;
  assert.equal(options.webPreferences, webPreferences);
  assert.equal(options.modal, false);
  assert.equal(options.parent, undefined);
  // The saved position on the second screen is kept.
  assert.deepEqual([options.x, options.y, options.width, options.height], [2100, 40, 460, 820]);
});

test("a draft window opens inside the app too", () => {
  const { open, external } = handler();
  assert.equal(open({ url: `${origin}/draft-window/abc?owner=1`, features: "width=760,height=900" }).action, "allow");
  assert.equal(open({ url: "https://example.com/draft-window/abc", features: "" }).action, "deny");
  assert.equal(external.length, 1);
});

test("the reader's AI window opens inside the app too", () => {
  const { open, external } = handler();
  assert.equal(open({ url: `${origin}/ai-window/abc?owner=1`, features: "width=620,height=900" }).action, "allow");
  assert.deepEqual(external, []);
});

test("other links and look-alike origins still open in the external browser", () => {
  const { open, external } = handler();
  for (const url of [
    "https://example.com/story-map-panel/abc",
    "https://roza.esheleyni.com.evil.test/story-map-panel/abc",
    `${origin}/books`,
    `${origin}/book-edit/abc`,
  ])
    assert.deepEqual(open({ url, features: "" }), { action: "deny" });
  assert.equal(external.length, 4);
  assert.equal(isStudioPopout("not a url", origin), false);
});

test("a position on a screen that is gone is dropped and the window is centered", () => {
  assert.deepEqual(panelBounds("width=460,height=820,left=5000,top=40", displays), {
    width: 460, height: 820, x: undefined, y: undefined, center: true,
  });
  assert.deepEqual(panelBounds("width=460,height=820", displays), { width: 460, height: 820 });
  assert.deepEqual(panelBounds("", displays), {});
});

test("the desktop build packages the pop-out module and the main process uses it", () => {
  const builder = fs.readFileSync(path.join(__dirname, "../desktop/electron-builder.yml"), "utf8");
  assert.match(builder, /^\s+- storyMapWindow\.cjs$/m);
  const main = fs.readFileSync(path.join(__dirname, "../desktop/main.cjs"), "utf8");
  assert.match(main, /setWindowOpenHandler\(createWindowOpenHandler\(/);
  assert.match(main, /did-create-window[\s\S]*guardNavigation\(child\.webContents\)/);
});
