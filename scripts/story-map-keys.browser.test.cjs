// Arrow keys on the Story Map: left and right between chapters, up and down between rows.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startStudioServer } = require("./fixtures/studioServer.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const bookId = "222222222222222222222222";
const paragraph = text => [{ type: "paragraph", children: [{ text }] }];
const id = (prefix, n) => prefix + String(n).padStart(23, "0");
const entity = (type, prefix, n, name) => ({ id: id(prefix, n), bookId, type, name, description: paragraph("") });
const initial = {
  id: bookId, userId: "111111111111111111111111", name: "The Shape of Quiet",
  createdAt: "2026-11-01T12:00:00.000Z", updatedAt: "2026-11-01T12:00:00.000Z",
  isArchived: false, notes: [],
  plotlines: Array.from({ length: 8 }, (_, n) => entity("plotlines", "a", n + 1, `Plot ${n + 1}`)),
  themes: [entity("themes", "b", 1, "Home")],
  characters: [entity("characters", "c", 1, "Mara")],
  chapters: Array.from({ length: 12 }, (_, n) => ({ ...entity("chapters", "d", n + 1, `Part ${n + 1}`), text: paragraph("Words.") })),
};

test("arrow keys move on the story map", { timeout: 120000 }, async () => {
  const { server, api, base } = await startStudioServer(initial);
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    const url = `${base}book-edit/${bookId}?workspace=story-map`;
    await page.goto(url);
    const grid = page.locator(".sm-scroll");
    await grid.waitFor();
    const press = async (target, ...keys) => { for (const key of keys) await target.keyboard.press(key); };
    const chapter = n => page.locator("thead th.is-selected .sm-chapter-number", { hasText: new RegExp(`^(Ch |פרק )?${n}$`) }).waitFor();
    const cell = name => page.locator(`.sm-cell.is-active[aria-label^="${name}"]`).waitFor();
    const inView = locator => locator.evaluate(element => {
      const box = element.getBoundingClientRect(), area = element.closest(".sm-scroll").getBoundingClientRect();
      const corner = document.querySelector(".sm-corner").getBoundingClientRect();
      const rtl = getComputedStyle(element).direction === "rtl";
      return box.top >= corner.bottom - 1 && box.bottom <= area.bottom + 1 &&
        (rtl ? box.right <= corner.left + 1 && box.left >= area.left - 1 : box.left >= corner.right - 1 && box.right <= area.right + 1);
    });

    // From nothing: the first chapter, then its rows, then along the row.
    await press(page, "ArrowRight");
    await chapter(1);
    await press(page, "ArrowRight", "ArrowDown", "ArrowDown");
    await cell("Plot 2 is not in chapter 2");
    await press(page, ...Array(7).fill("ArrowRight"), ...Array(7).fill("ArrowDown"));
    await cell("Home is not in chapter 9");
    assert.equal(await inView(page.locator(".sm-cell.is-active")), true, "scrolled into view");
    await press(page, ...Array(8).fill("ArrowLeft"), ...Array(8).fill("ArrowUp"));
    await cell("Plot 1 is not in chapter 1");
    assert.equal(await inView(page.locator(".sm-cell.is-active")), true, "scrolled back, not under the titles");
    // The edges: nothing to the left; above the first row is the chapter itself.
    await press(page, "ArrowLeft", "ArrowUp", "ArrowUp");
    await chapter(1);
    assert.equal(await page.locator(".sm-cell.is-active").count(), 0);

    // Hidden rows are skipped.
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    await press(page, ...Array(9).fill("ArrowDown"));
    await cell("Mara is not in chapter 1");
    await press(page, "ArrowDown");
    await cell("Mara is not in chapter 1");

    // Typing keeps its arrow keys.
    await page.getByRole("button", { name: "Add to this chapter", exact: true }).click();
    const beat = page.locator("#sm-beat-note");
    await beat.fill("ab");
    await beat.press("ArrowLeft");
    await page.keyboard.type("x");
    assert.equal(await beat.inputValue(), "axb");
    await chapter(1);

    // A highlighted row: up and down move the highlight.
    await page.locator(".sm-lane-label", { hasText: "Plot 3" }).click();
    await press(page, "ArrowDown");
    await page.locator('.sm-lane-label[aria-pressed="true"]', { hasText: "Plot 4" }).waitFor();
    assert.match(await page.evaluate(() => document.activeElement.textContent), /^Plot 4/, "keyboard focus follows");
    await press(page, "ArrowRight", "ArrowRight");
    await cell("Plot 4 is not in chapter 2");
    await press(page, "ArrowUp");
    await cell("Plot 3 is not in chapter 2");
    assert.equal(await page.locator(".sm-lane:not(.is-dim) .sm-cell.is-active").count(), 1, "the row is not dimmed");

    // The pop-out window moves the same map.
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Open in new window", exact: true }).click()]);
    await popup.getByRole("heading", { name: "Part 2" }).waitFor();
    await press(popup, "ArrowRight");
    await popup.getByRole("heading", { name: "Part 3" }).waitFor();
    await press(popup, "ArrowDown");
    await cell("Plot 4 is not in chapter 3");
    await popup.close();

    // Hebrew reads right to left, so the left arrow goes to the next chapter.
    await page.waitForTimeout(1500);
    api.book = { ...api.book, language: "he" };
    await page.goto(url);
    await grid.waitFor();
    await press(page, "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowDown", ...Array(6).fill("ArrowLeft"));
    await chapter(8);
    assert.equal(await inView(page.locator(".sm-cell.is-active")), true, "scrolled into view in Hebrew");
    await page.screenshot({ path: require("node:path").join(process.env.STUDIO_SCREENSHOT_DIR || ".", "story-map-keys-rtl.png") });
  } finally {
    await browser?.close();
    await server.close();
  }
});
