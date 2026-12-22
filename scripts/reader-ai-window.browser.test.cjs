// The reader's AI conversations in their own window. The real app and a real EPUB, against a mock API.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const JSZip = require("../frontend/node_modules/jszip");
const { startStudioServer } = require("./fixtures/studioServer.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const shots = process.env.READER_SCREENSHOT_DIR;
const bookId = "666666666666666666666666";
const xhtml = body => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>A</title></head><body>${body}</body></html>`;

function epub() {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file("book.opf", '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">ai</dc:identifier><dc:title>The Quiet House</dc:title><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>');
  zip.file("a.xhtml", xhtml("<p>The house keeps memories. She opened every window. Nobody answered the letter.</p>"));
  zip.file("nav.xhtml", xhtml('<nav epub:type="toc"><ol><li><a href="a.xhtml">A</a></li></ol></nav>'));
  return zip.generateAsync({ type: "nodebuffer" });
}

const now = new Date().toISOString();
const book = {
  id: bookId, title: "The Quiet House", author: "Fixture", cover: "", filename: "a.epub", size: 1, createdAt: now, updatedAt: now,
  state: { location: "", progress: 0, savedAt: 0,
    preferences: { fontSize: 20, fontFamily: "serif", lineHeight: 1.7, width: "comfortable", theme: "sepia", flow: "paginated" } },
};

test("AI conversations open in their own window, work through the reader, and come back", { timeout: 120000 }, async () => {
  const file = await epub();
  const saved = new Map();
  const questions = [];
  let hold = null;
  const respond = async (req, res, send) => {
    if (!req.url.startsWith("/reader")) return false;
    const [url] = req.url.split("?");
    let body = "";
    for await (const chunk of req) body += chunk;
    if (url === `/reader/${bookId}`) send(book);
    else if (url === `/reader/${bookId}/file`) res.end(file);
    else if (url.startsWith(`/reader/${bookId}/conversations`)) {
      const [, , , , id, action] = url.split("/");
      if (!id && req.method === "POST") {
        const input = JSON.parse(body);
        const created = { id: `c${saved.size + 1}`, title: `Conversation ${saved.size + 1}`, turns: [], spoilersAllowed: false, createdAt: now, updatedAt: now,
          passage: input.passageCfi ? { cfi: input.passageCfi, endCfi: input.passageEndCfi, text: "The house keeps memories." } : undefined };
        saved.set(created.id, created);
        send(created);
      } else if (!id) send({ items: [...saved.values()], nextCursor: null });
      else if (action === "messages") {
        const input = JSON.parse(body);
        questions.push(input);
        if (hold) await hold;
        const old = saved.get(id);
        const next = { ...old, turns: [...old.turns, { id: input.requestId, question: input.question, answer: `Answer to ${input.question || "the passage"}`,
          status: "completed", passage: old.passage, currentCfi: input.currentCfi, createdAt: now }] };
        saved.set(id, next);
        send(next);
      } else send(saved.get(id));
    } else if (/flags|annotations|documents/.test(url)) send([]);
    else {
      res.statusCode = 404;
      res.end(JSON.stringify({ status: "fail", message: "Not in this fixture" }));
    }
    return true;
  };
  const { server, base } = await startStudioServer({ id: "222222222222222222222222", userId: "111111111111111111111111", name: "", chapters: [] }, { respond });
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    const errors = [];
    context.on("weberror", error => errors.push(error.error().message));
    const shot = (target, name) => shots && target.screenshot({ path: path.join(shots, `reader-ai-window-${name}.png`) });
    const popOut = async () => {
      const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Open in new window", exact: true }).click()]);
      await popup.locator(".reader-groups-workspace").waitFor();
      return popup;
    };
    const input = target => target.locator(".reader-group-view:not([hidden]) textarea");
    const panel = page.locator(".reader-chat-panel");

    await page.goto(`${base}reader/${bookId}`, { waitUntil: "commit" });
    const askAi = page.locator(".reader-sentence-actions").getByRole("button", { name: "Ask AI", exact: true });
    await page.frameLocator(".reader-viewport iframe, .reader-shell iframe").getByText("The house keeps memories.").waitFor({ timeout: 60000 });
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Reader menu", exact: true }).click();
    await page.getByRole("button", { name: "Sentence Mode", exact: true }).click();
    await page.locator(".reader-sentence-mode").getByText("The house keeps memories.").first().waitFor({ timeout: 60000 });
    await page.locator(".reader-mode-restoring").waitFor({ state: "detached" });
    await askAi.click();
    await panel.waitFor();
    await input(page).fill("A draft from the reader");
    await shot(page, "docked");

    // The panel leaves the reader, with its draft and quoted passage.
    let popup = await popOut();
    assert.ok(new URL(popup.url()).pathname.startsWith("/ai-window/"));
    await panel.waitFor({ state: "detached" });
    assert.equal(await input(popup).inputValue(), "A draft from the reader");
    assert.equal(await popup.title(), "AI conversations · The Quiet House");
    await popup.locator(".reader-chat-quote").first().waitFor();
    assert.equal(await popup.getByRole("button", { name: "Open in new window" }).count(), 0);

    // Fast typing in the middle of the text keeps the cursor in place.
    await input(popup).fill("What  this?");
    await input(popup).evaluate(node => node.setSelectionRange(5, 5));
    await popup.keyboard.type("exactly is the meaning of", { delay: 2 });
    assert.equal(await input(popup).inputValue(), "What exactly is the meaning of this?");

    // Enter sends once, clears the draft, and shows the answer. The next draft survives the answer.
    let release;
    hold = new Promise(resolve => (release = resolve));
    await popup.keyboard.press("Enter");
    await popup.waitForFunction(() => document.querySelector(".reader-group-view:not([hidden]) textarea").value === "");
    await popup.keyboard.type("Next question");
    release();
    hold = null;
    await popup.getByText("Answer to What exactly is the meaning of this?").waitFor();
    assert.equal(questions.length, 1);
    assert.ok(questions[0].passageCfi, "the quoted passage is sent");
    assert.equal(await input(popup).inputValue(), "Next question");
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".reader-chat-ready-toast").count(), 0, "an answer visible in the window needs no notice");
    await shot(popup, "popup");
    await shot(page, "reader");

    // The quote's mark can be switched off and on again.
    const markToggle = popup.locator(".reader-passage-mark-toggle").first();
    assert.equal(await markToggle.getAttribute("aria-pressed"), "true");
    await markToggle.click();
    await popup.locator('.reader-passage-mark-toggle[aria-pressed="false"]').first().waitFor();
    await popup.locator(".reader-passage-mark-toggle").first().click();

    // Ask AI in the reader adds a tab to the window. The reader stays free of the panel.
    await askAi.click();
    await popup.waitForFunction(() => document.querySelectorAll('[role="tab"]').length === 2);
    assert.equal(await panel.count(), 0);
    await popup.getByRole("button", { name: "Split beside", exact: true }).click();
    await popup.waitForFunction(() => document.querySelectorAll(".reader-group-heading").length === 2);
    await shot(popup, "split");
    await popup.getByRole("button", { name: "Merge columns", exact: true }).click();
    await popup.waitForFunction(() => document.querySelectorAll(".reader-group-heading").length === 1);

    // A reload keeps the drafts.
    await input(popup).fill("Kept over a reload");
    await popup.reload();
    await popup.locator(".reader-groups-workspace").waitFor();
    assert.equal(await input(popup).inputValue(), "Kept over a reload");

    // Back beside the book.
    await Promise.all([popup.waitForEvent("close"), popup.getByRole("button", { name: "Move back beside the book", exact: true }).click()]);
    await panel.waitFor();
    assert.equal(await input(page).inputValue(), "Kept over a reload");

    // Closing the window leaves the conversations closed. Ask AI opens the panel again.
    popup = await popOut();
    await input(popup).fill("Typed before closing");
    await popup.close({ runBeforeUnload: true });
    await page.waitForTimeout(1500);
    assert.equal(await panel.count(), 0);
    await askAi.click();
    await panel.waitFor();
    await page.locator('[role="tab"]').nth(1).click();
    assert.equal(await input(page).inputValue(), "Typed before closing");

    // Leaving the book closes the window.
    popup = await popOut();
    await Promise.all([popup.waitForEvent("close"), page.goto("about:blank")]);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
