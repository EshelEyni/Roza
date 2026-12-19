// A chapter draft in its own window. Real components against a mock API.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { startStudioServer } = require("./fixtures/studioServer.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const shots = process.env.STUDIO_SCREENSHOT_DIR || path.resolve(__dirname, "..");
const paragraph = text => [{ type: "paragraph", children: [{ text }] }];
const bookId = "222222222222222222222222";
const userId = "111111111111111111111111";
const chapterId = "333333333333333333333333";
const draft = (id, name, text, extra) => ({
  id, chapterId, name, text: paragraph(text), annotations: [], format: "prose",
  createdAt: "2026-11-02T12:00:00.000Z", updatedAt: "2026-11-02T12:00:00.000Z", ...extra,
});
const initial = {
  id: bookId, userId, name: "The Shape of Quiet",
  createdAt: "2026-11-01T12:00:00.000Z", updatedAt: "2026-11-01T12:00:00.000Z",
  isArchived: false, characters: [], themes: [], notes: [], plotlines: [],
  chapters: [
    {
      id: chapterId, bookId, type: "chapters", name: "The house by the sea", description: paragraph(""),
      text: paragraph("Mara returned to the coast."),
      drafts: [
        draft("draft-one", "Draft 1", "Mara never left the coast."),
        draft("draft-two", "Draft 2", "The coast had waited.", { summary: "Opens with the place." }),
      ],
    },
    { id: "444444444444444444444444", bookId, type: "chapters", name: "An unopened letter", description: paragraph(""), text: paragraph("The letter had waited.") },
  ],
};

const waitSaved = page =>
  page.waitForFunction(() => document.querySelector(".ws-save")?.textContent.includes("All changes saved"));

test("a draft opens in its own window, saves through the studio, and comes back", { timeout: 240000 }, async () => {
  const { server, api, base } = await startStudioServer(initial);
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    context.on("weberror", error => errors.push(error.error().message));
    page.on("dialog", dialog => void dialog.accept());
    const stored = id => api.book.chapters[0].drafts.find(d => d.id === id);
    const textOf = id => stored(id).text.map(block => block.children.map(leaf => leaf.text).join("")).join("\n");
    const mainEditor = page.locator(".ws-main-pane [contenteditable]").first();
    const sidePane = page.locator(".ws-draft-pane:not([hidden])");
    const bar = page.locator(".ws-draft-window-bar");
    const popupFrom = async click => (await Promise.all([page.waitForEvent("popup"), click()]))[0];
    const editorIn = popup => popup.locator(".ws-draft-pane [data-slate-editor]");

    // From the side-by-side view.
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters&studioItem=${chapterId}&draft=draft-one`);
    await sidePane.waitFor();
    await page.screenshot({ path: path.join(shots, "draft-window-split.png") });
    const popup = await popupFrom(() => sidePane.getByRole("button", { name: "Open in new window", exact: true }).click());
    await editorIn(popup).waitFor();
    assert.ok(new URL(popup.url()).pathname.startsWith("/draft-window/"));
    assert.equal(await popup.locator(".app-workspace-chrome, .ws-header, .ws-sidebar").count(), 0);
    await bar.getByText("Draft 1 is open in its own window.").waitFor();
    assert.equal(await sidePane.count(), 0, "the studio shows Main alone");
    assert.equal(await mainEditor.getAttribute("contenteditable"), "true", "Main can be edited");

    // Fast typing in the draft keeps every character and saves.
    await editorIn(popup).click();
    await popup.keyboard.press("Control+End");
    await popup.keyboard.type(" She only dreamed of leaving, night after night.", { delay: 3 });
    const typed = "Mara never left the coast. She only dreamed of leaving, night after night.";
    assert.equal(await editorIn(popup).innerText(), typed);
    // Typing in Main at the same time changes only Main.
    await mainEditor.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" At last.", { delay: 3 });
    await waitSaved(page);
    await page.waitForTimeout(1200);
    assert.equal(textOf("draft-one"), typed);
    assert.equal(api.book.chapters[0].text[0].children[0].text, "Mara returned to the coast. At last.");
    assert.equal(await editorIn(popup).innerText(), typed);
    assert.equal(await popup.locator(".ws-save").innerText(), "All changes saved");

    // Compare uses the Main text as it is now.
    await popup.getByRole("button", { name: "Compare changes", exact: true }).click();
    await popup.locator(".ws-draft-change-count").waitFor();
    await popup.screenshot({ path: path.join(shots, "draft-window-popout.png") });
    await page.screenshot({ path: path.join(shots, "draft-window-main.png") });
    await popup.getByRole("button", { name: "Compare changes", exact: true }).click();

    // A reload of the draft window keeps it open, with the newest text.
    await popup.reload();
    await editorIn(popup).getByText(typed).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await bar.count(), 1);

    // Browser history cannot open a second editor for the same draft.
    await page.goBack();
    await page.waitForTimeout(300);
    assert.equal(await sidePane.count(), 0);

    // The window switches to the other draft.
    await popup.getByLabel("Switch draft").click();
    await popup.getByRole("button", { name: /^Draft 2/ }).click();
    await editorIn(popup).getByText("The coast had waited.").waitFor();
    await bar.getByText("Draft 2 is open in its own window.").waitFor();

    // A newer server version replaces the text in the window.
    api.book = structuredClone(api.book);
    stored("draft-two").text = paragraph("The coast had waited for years.");
    api.book.updatedAt = new Date(Date.parse(api.book.updatedAt) + 5000).toISOString();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await editorIn(popup).getByText("The coast had waited for years.").waitFor();

    // A name typed just before the window closes is kept, and the draft is beside Main again.
    await popup.getByRole("textbox", { name: "Draft name" }).fill("The long wait");
    await popup.close({ runBeforeUnload: true });
    await sidePane.waitFor();
    assert.equal(await sidePane.getByRole("textbox", { name: "Draft name" }).inputValue(), "The long wait");
    assert.equal(await sidePane.locator("[data-slate-editor]").innerText(), "The coast had waited for years.");
    assert.equal(await bar.count(), 0);

    // From the version menu, while the author then moves to another chapter.
    await page.locator(".ws-version").click();
    await page.screenshot({ path: path.join(shots, "draft-window-menu.png") });
    const second = await popupFrom(() => page.getByRole("button", { name: "Open Draft 1 in new window", exact: true }).click());
    await editorIn(second).getByText(typed).waitFor();
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters&studioItem=444444444444444444444444`).catch(() => {});
    assert.equal(second.isClosed() || await second.waitForEvent("close").then(() => true), true, "leaving the studio closes the window");

    await mainEditor.waitFor();
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters&studioItem=${chapterId}`);
    await mainEditor.waitFor();
    await page.locator(".ws-version").click();
    const third = await popupFrom(() => page.getByRole("button", { name: "Open Draft 1 in new window", exact: true }).click());
    await editorIn(third).waitFor();
    await page.locator(".ws-sidebar").getByText("An unopened letter").click();
    await mainEditor.getByText("The letter had waited.").waitFor();
    assert.equal(third.isClosed(), false, "another chapter in the studio keeps the window");
    await editorIn(third).click();
    await third.keyboard.press("Control+End");
    await third.keyboard.type(" Again.", { delay: 3 });
    // "Bring draft back" returns to the draft's own chapter.
    await Promise.all([
      third.waitForEvent("close"),
      third.getByRole("button", { name: "Bring draft back", exact: true }).click(),
    ]);
    await sidePane.locator("[data-slate-editor]").getByText(`${typed} Again.`).waitFor();

    // Promoting from the window asks there, replaces Main, and closes the window.
    const fourth = await popupFrom(() => sidePane.getByRole("button", { name: "Open in new window", exact: true }).click());
    await editorIn(fourth).waitFor();
    await fourth.getByRole("button", { name: "Promote to Main", exact: true }).click();
    await Promise.all([
      fourth.waitForEvent("close"),
      fourth.locator("dialog").getByRole("button", { name: "Promote to Main", exact: true }).click(),
    ]);
    await mainEditor.getByText(`${typed} Again.`).waitFor();
    assert.equal(await sidePane.count(), 0);
    await waitSaved(page);
    await page.waitForTimeout(1200);
    assert.equal(api.book.chapters[0].mainSourceDraftId, "draft-one");
    assert.equal(api.book.chapters[0].drafts.length, 3, "the old Main is a backup");

    // A blocked window says so and leaves the draft where it was.
    await page.goto(`${base}book-edit/${bookId}?workspace=chapters&studioItem=${chapterId}&draft=draft-two`);
    await sidePane.waitFor();
    await page.evaluate(() => { window.open = () => null; });
    await sidePane.getByRole("button", { name: "Open in new window", exact: true }).click();
    await page.getByRole("alert").getByText("The new window did not open.").waitFor();
    assert.equal(await sidePane.count(), 1);

    // Phones cannot keep two windows open.
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(await page.locator(".ws-draft-popout").isVisible(), false);
    await page.setViewportSize({ width: 1400, height: 900 });

    // Hebrew and dark mode follow the studio.
    api.book = { ...api.book, language: "he" };
    await page.evaluate(() => localStorage.setItem("roza:studio:theme", "dark"));
    await page.reload();
    await sidePane.waitFor();
    const hebrew = await popupFrom(() => sidePane.getByRole("button", { name: "פתיחה בחלון חדש", exact: true }).click());
    await editorIn(hebrew).waitFor();
    assert.equal(await hebrew.locator("main.ws").getAttribute("dir"), "rtl");
    assert.match(await hebrew.locator("main.ws").getAttribute("class"), /ws-dark/);
    await hebrew.screenshot({ path: path.join(shots, "draft-window-rtl-dark.png") });

    // If the studio stops answering, the window warns that edits are not saved.
    await hebrew.evaluate(() => { BroadcastChannel.prototype.postMessage = () => {}; });
    await editorIn(hebrew).click();
    await hebrew.keyboard.type("x");
    await hebrew.getByRole("alert").waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
