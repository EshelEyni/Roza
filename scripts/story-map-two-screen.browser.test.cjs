// Ticket #121: direct saves with no local draft, Story Map Focus mode, and the
// "Book at a Glance" panel in its own window. Real components against a mock API.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { applySave, manuscriptsPage } = require("./fixtures/bookSaveMock.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const root = path.resolve(__dirname, "..");
const paragraph = text => [{ type: "paragraph", children: [{ text }] }];
const bookId = "222222222222222222222222";
const userId = "111111111111111111111111";
const initial = {
  id: bookId,
  userId,
  name: "The Shape of Quiet",
  createdAt: "2026-11-01T12:00:00.000Z",
  updatedAt: "2026-11-01T12:00:00.000Z",
  isArchived: false,
  characters: [],
  themes: [],
  notes: [],
  plotlines: [
    { id: "555555555555555555555555", bookId, type: "plotlines", name: "The letter", color: "#2e6688", description: paragraph("Will Mara open it?") },
  ],
  chapters: [
    {
      id: "333333333333333333333333", bookId, type: "chapters", name: "The house by the sea",
      description: paragraph("A homecoming."),
      planning: { themes: [], characters: [], plotlines: [{ entityId: "555555555555555555555555", note: "Mara leaves the letter unopened." }] },
      text: paragraph("When Mara returned to the coast, the house was as she remembered it."),
    },
    {
      id: "444444444444444444444444", bookId, type: "chapters", name: "An unopened letter",
      description: paragraph(""),
      text: paragraph("The letter had waited twenty years."),
    },
  ],
};

async function startServer() {
  const { createServer } = await import(pathToFileURL(path.join(root, "frontend/node_modules/vite/dist/node/index.js")));
  const { default: react } = await import(pathToFileURL(path.join(root, "frontend/node_modules/@vitejs/plugin-react/dist/index.mjs")));
  const deps = ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "slate", "slate-react", "slate-history",
    "@dnd-kit/core", "@dnd-kit/sortable", "react-icons", "i18next", "react-i18next", "axios"];
  const server = await createServer({
    configFile: false,
    appType: "custom",
    root,
    publicDir: path.join(root, "frontend/public"),
    cacheDir: path.join(root, ".studio-test-cache"),
    plugins: [react()],
    css: {
      postcss: {
        plugins: [
          require("../frontend/node_modules/tailwindcss")({
            ...require("../frontend/tailwind.config.cjs"),
            content: [path.join(root, "frontend/src/**/*.{ts,tsx}")],
          }),
          require("../frontend/node_modules/autoprefixer"),
        ],
      },
    },
    resolve: {
      alias: deps.map(name => ({ find: name, replacement: path.join(root, "frontend/node_modules", name).replaceAll("\\", "/") })),
    },
    optimizeDeps: { entries: ["scripts/fixtures/writing-studio.tsx"] },
    server: { host: "127.0.0.1", port: 0, fs: { allow: [root, path.join(root, "frontend/node_modules"), "C:/dev/Roza/frontend/node_modules"] } },
  });
  const api = { book: structuredClone(initial), saves: [] };
  server.middlewares.use("/api/", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const send = data => res.end(JSON.stringify({ status: "success", data }));
    if (req.url.startsWith("/reader")) return send({ enabled: false });
    if (req.url.startsWith("/book/manuscripts")) return send(manuscriptsPage([api.book]));
    if (req.url.startsWith("/auth") || req.url.startsWith("/user")) return send({ id: userId, language: "en", roles: ["admin"] });
    if (req.method === "PATCH") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const incoming = JSON.parse(raw);
      api.saves.push(incoming);
      const previousUpdatedAt = api.book.updatedAt;
      api.book = { ...applySave(api.book, incoming), updatedAt: new Date(Date.parse(previousUpdatedAt) + 1000).toISOString() };
      return send({ id: api.book.id, updatedAt: api.book.updatedAt, wordGoal: api.book.wordGoal, previousUpdatedAt });
    }
    if (/^\/book\/[a-f0-9]{24}\/version/.test(req.url)) return send({ id: api.book.id, updatedAt: api.book.updatedAt });
    if (/^\/book\/[a-f0-9]{24}/.test(req.url)) return send(api.book);
    return send([api.book]);
  });
  server.middlewares.use(async (req, res) => {
    if (req.url.startsWith("/.well-known/")) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("Content-Type", "text/html");
    res.end(await server.transformIndexHtml(req.url,
      '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="/scripts/fixtures/writing-studio.tsx"></script></body></html>'));
  });
  await server.listen();
  return { server, api, base: server.resolvedUrls.local[0] };
}

// The save status sits in the book header, which Focus mode hides, so read its text.
const waitSaved = page =>
  page.waitForFunction(() => document.querySelector(".ws-save")?.textContent.includes("All changes saved"));
const isShown = locator => locator.evaluate(element => getComputedStyle(element).display !== "none" && element.getClientRects().length > 0);

test("story map works on two screens: direct saves, focus mode and a pop-out panel", { timeout: 240000 }, async () => {
  const { server, api, base } = await startServer();
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => void dialog.accept());

    // Part 1. An old browser draft is deleted on load and never shows the recovery notice.
    const draftKey = `roza:writing-draft:${userId}:${bookId}`;
    await page.goto(base + "books");
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ book: { id: "x" }, base: "old" })), draftKey);
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters`);
    const editor = page.locator(".ws-main-pane [contenteditable]").first();
    await editor.waitFor();
    assert.equal(await page.getByText("A local draft is waiting.").count(), 0);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), draftKey), null);

    // Typing saves once, after a short pause, straight to the server.
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Still.", { delay: 60 });
    await waitSaved(page);
    await page.waitForTimeout(1200);
    assert.equal(api.saves.length, 1);
    assert.equal(api.saves[0].updatedAt, undefined, "Writing Studio sends no version check");
    assert.match(api.book.chapters[0].text[0].children[0].text, /remembered it\. Still\.$/);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith("roza:writing-draft:"))), false);

    // Part 2. Focus mode hides the app header, the book header and the sidebar.
    await page.goto(`${base}book-edit/${bookId}?workspace=story-map`);
    const map = page.getByRole("region", { name: "Story grid" });
    await map.waitFor();
    await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
    const focusButton = page.locator(".sm-focus-toggle");
    assert.equal(await focusButton.getAttribute("aria-pressed"), "false");
    await focusButton.click();
    assert.equal(await focusButton.getAttribute("aria-pressed"), "true");
    assert.equal(await focusButton.innerText(), "Exit focus mode");
    for (const selector of [".app-workspace-chrome", ".ws-header", "#studio-navigation", ".ws-sidebar-restore", ".ws-mobile-nav"])
      assert.equal(await page.locator(selector).evaluateAll(els => els.some(el => el.getClientRects().length > 0)), false, selector);
    const layout = await page.locator(".sm").boundingBox();
    assert.ok(layout.y <= 1 && layout.x <= 1 && layout.width >= 1399, JSON.stringify(layout));
    await page.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOT_DIR || root, "story-map-focus.png") });

    // Only the button ends it: not Escape, not a click on the grid, not another chapter.
    await page.keyboard.press("Escape");
    await map.click({ position: { x: 5, y: 5 } });
    await map.getByRole("button", { name: "Chapter 2: An unopened letter", exact: true }).click();
    assert.equal(await focusButton.getAttribute("aria-pressed"), "true");
    assert.equal(await isShown(page.locator(".ws-header")), false);

    // The choice is remembered, and it applies only to the Story Map.
    await page.reload();
    await map.waitFor();
    assert.equal(await page.locator(".sm-focus-toggle").getAttribute("aria-pressed"), "true");
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters`);
    await editor.waitFor();
    assert.equal(await isShown(page.locator(".ws-header")), true);
    await page.goto(`${base}book-edit/${bookId}?workspace=story-map`);
    await map.waitFor();
    assert.equal(await isShown(page.locator(".ws-header")), false);

    // Leaving Focus mode restores the layout, with the sidebar still hidden as before.
    await focusButton.click();
    assert.equal(await focusButton.getAttribute("aria-pressed"), "false");
    assert.equal(await isShown(page.locator(".ws-header")), true);
    assert.equal(await isShown(page.locator(".app-workspace-chrome")), true);
    assert.equal(await isShown(page.locator("#studio-navigation")), false);
    assert.equal(await isShown(page.locator(".ws-sidebar-restore")), true);
    await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
    await focusButton.click();

    // Part 3. The details panel moves to its own window.
    const savesBefore = api.saves.length;
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("button", { name: "Open in new window", exact: true }).click(),
    ]);
    const popupPanel = popup.getByRole("complementary", { name: "Story map details" });
    await popupPanel.waitFor();
    assert.equal(await page.locator(".sm-panel").count(), 0, "the main window shows no panel");
    assert.ok(new URL(popup.url()).pathname.startsWith("/story-map-panel/"));
    assert.equal(await popup.locator(".app-workspace-chrome, .ws-header, .ws-sidebar").count(), 0);

    // A click in the main grid shows that chapter in the pop-out at once.
    await map.getByRole("button", { name: "Chapter 1: The house by the sea", exact: true }).click();
    await popupPanel.getByRole("heading", { name: "The house by the sea" }).waitFor();
    await map.getByRole("button", { name: "Chapter 2: An unopened letter", exact: true }).click();
    await popupPanel.getByRole("heading", { name: "An unopened letter" }).waitFor();

    // A summary written in the pop-out reaches the main grid and saves once.
    await popupPanel.getByRole("button", { name: "Add summary", exact: true }).click();
    const summary = popupPanel.locator(".sm-summary-editor [contenteditable]");
    await summary.click();
    await popup.keyboard.type("Mara finds the letter.", { delay: 20 });
    await page.locator(".sm-chapter-summary", { hasText: "Mara finds the letter." }).waitFor();
    await popupPanel.getByRole("button", { name: "Done", exact: true }).click();
    await waitSaved(page);
    await page.waitForTimeout(1200);
    assert.equal(api.saves.length, savesBefore + 1);
    assert.equal(api.book.chapters[1].description[0].children[0].text, "Mara finds the letter.");
    await popupPanel.getByText("Mara finds the letter.").waitFor();

    // A beat typed in the pop-out keeps every character.
    await map.getByRole("button", { name: "The letter is not in chapter 2", exact: true }).click();
    await popupPanel.getByRole("button", { name: "Add to this chapter", exact: true }).click();
    const beat = popupPanel.getByRole("textbox", { name: "What happens to this thread in this chapter?" });
    await beat.click();
    await popup.keyboard.type("She reads it at dawn.", { delay: 5 });
    assert.equal(await beat.inputValue(), "She reads it at dawn.");
    await map.getByRole("button", { name: "The letter in chapter 2: She reads it at dawn.", exact: true }).waitFor();
    await page.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOT_DIR || root, "story-map-popout-main.png") });
    await popup.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOT_DIR || root, "story-map-popout-panel.png") });

    // Closing the pop-out brings the panel back.
    await popup.close();
    await page.locator(".sm-panel").waitFor();

    // "Bring panel back" closes the pop-out.
    const [second] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("button", { name: "Open in new window", exact: true }).click(),
    ]);
    await second.getByRole("complementary", { name: "Story map details" }).waitFor();
    await Promise.all([
      second.waitForEvent("close"),
      page.getByRole("button", { name: "Bring panel back", exact: true }).click(),
    ]);
    await page.locator(".sm-panel").waitFor();

    // Leaving the Story Map closes the pop-out.
    const [third] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("button", { name: "Open in new window", exact: true }).click(),
    ]);
    await third.getByRole("complementary", { name: "Story map details" }).waitFor();
    await Promise.all([third.waitForEvent("close"), page.goto(`${base}book-edit/${bookId}?workspace=chapters`)]);

    await waitSaved(page);
    assert.equal(api.saves.every(save => save.updatedAt === undefined), true);

    // Hebrew and dark mode: both windows follow the book language and the studio theme.
    api.book = { ...api.book, language: "he" };
    await page.evaluate(() => localStorage.setItem("roza:studio:theme", "dark"));
    await page.goto(`${base}book-edit/${bookId}?workspace=story-map`);
    await page.getByRole("button", { name: "יציאה ממצב מיקוד", exact: true }).waitFor();
    assert.equal(await page.locator("main.ws").getAttribute("dir"), "rtl");
    const [hebrew] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("button", { name: "פתיחה בחלון חדש", exact: true }).click(),
    ]);
    await hebrew.getByText("הספר במבט אחד", { exact: true }).waitFor();
    assert.equal(await hebrew.locator("main.ws").getAttribute("dir"), "rtl");
    assert.match(await hebrew.locator("main.ws").getAttribute("class"), /ws-dark/);
    await page.getByRole("button", { name: "החזרת הלוח לחלון", exact: true }).waitFor();
    await page.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOT_DIR || root, "story-map-focus-rtl-dark.png") });
    await hebrew.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOT_DIR || root, "story-map-popout-rtl-dark.png") });
    await Promise.all([hebrew.waitForEvent("close"), page.getByRole("button", { name: "החזרת הלוח לחלון", exact: true }).click()]);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
