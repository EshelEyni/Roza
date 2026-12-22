// The arrows beside the sentence in Sentence Mode. The real app and a real EPUB, against a mock API.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const JSZip = require("../frontend/node_modules/jszip");
const { startStudioServer } = require("./fixtures/studioServer.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const shots = process.env.READER_SCREENSHOT_DIR;
const long = `Nobody answered ${"the very long letter that lay on the table ".repeat(40)}again.`;
const bookId = "666666666666666666666666";
const xhtml = body => `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>A</title></head><body>${body}</body></html>`;

function epub() {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file("META-INF/container.xml", '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file("book.opf", '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">ai</dc:identifier><dc:title>The Quiet House</dc:title><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>');
  zip.file("a.xhtml", xhtml(`<p>The house keeps memories. She opened every window. ${long}</p>`));
  zip.file("nav.xhtml", xhtml('<nav epub:type="toc"><ol><li><a href="a.xhtml">A</a></li></ol></nav>'));
  return zip.generateAsync({ type: "nodebuffer" });
}

const now = new Date().toISOString();
const book = {
  id: bookId, title: "The Quiet House", author: "Fixture", cover: "", filename: "a.epub", size: 1, createdAt: now, updatedAt: now,
  state: { location: "", progress: 0, savedAt: 0,
    preferences: { fontSize: 20, fontFamily: "serif", lineHeight: 1.7, width: "comfortable", theme: "sepia", flow: "paginated" } },
};

test("Sentence Mode has page mode's arrows beside the text on desktop only", { timeout: 120000 }, async () => {
  const file = await epub();
  const respond = async (req, res, send) => {
    if (!req.url.startsWith("/reader")) return false;
    const [url] = req.url.split("?");
    if (url === `/reader/${bookId}`) send(book);
    else if (url === `/reader/${bookId}/file`) res.end(file);
    else if (url.endsWith("/conversations")) send({ items: [], nextCursor: null });
    else if (/flags|annotations|documents/.test(url)) send([]);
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
    const page = await browser.newPage({ viewport: { width: 1920, height: 950 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const shot = name => shots && page.screenshot({ path: path.join(shots, `reader-sentence-arrows-${name}.png`) });
    const mode = page.locator(".reader-sentence-mode");
    const text = mode.locator(".reader-sentence-text");
    const previous = mode.getByRole("button", { name: "Previous sentence", exact: true });
    const next = mode.getByRole("button", { name: "Next sentence", exact: true });
    const showing = value => page.waitForFunction(value => document.querySelector(".reader-sentence-text")?.textContent.startsWith(value), value);
    const look = locator => locator.evaluate(node => {
      const style = getComputedStyle(node);
      return [style.width, style.height, style.borderRadius, style.opacity, style.borderTopWidth];
    });

    await page.goto(`${base}reader/${bookId}`, { waitUntil: "commit" });
    await page.frameLocator(".reader-viewport iframe").getByText("The house keeps memories.").waitFor({ timeout: 60000 });
    await page.waitForTimeout(500);
    const pageArrow = await look(page.locator(".reader-paper .reader-page-turn-next"));
    await page.getByRole("button", { name: "Reader menu", exact: true }).click();
    await page.getByRole("button", { name: "Sentence Mode", exact: true }).click();
    await showing("The house");
    await page.locator(".reader-mode-restoring").waitFor({ state: "detached" });

    // The first sentence has nothing before it.
    assert.equal(await previous.isDisabled(), true);
    const disabledArrow = await look(previous);
    assert.deepEqual(disabledArrow.slice(0, 3), pageArrow.slice(0, 3));
    await shot("first");

    await next.click();
    await showing("She opened");
    assert.equal(await previous.isEnabled(), true);
    await previous.click();
    await showing("The house");
    await shot("wide");

    // The margin around the arrow turns too, one sentence at a time.
    const area = await mode.locator(".reader-page-turn-area").last().boundingBox();
    await page.mouse.click(area.x + area.width - 10, area.y + 20);
    await showing("She opened");

    // The text itself does not turn.
    await text.click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(200);
    await showing("She opened");

    // A long sentence still fits between the arrows, also in a narrow desktop window.
    await next.click();
    await showing("Nobody answered");
    assert.equal(await next.isDisabled(), true);
    for (const width of [1920, 1040]) {
      await page.setViewportSize({ width, height: 950 });
      await page.waitForTimeout(300);
      const fit = await text.evaluate(node => ({ tall: node.scrollHeight - node.clientHeight, wide: node.scrollWidth - node.clientWidth }));
      assert.ok(fit.tall <= 1 && fit.wide <= 1, JSON.stringify(fit));
      const [left, middle, right] = [await previous.boundingBox(), await text.boundingBox(), await next.boundingBox()];
      assert.ok(left.x >= 0 && left.x + left.width <= middle.x, `${width}: left arrow is beside the text`);
      assert.ok(right.x >= middle.x + middle.width && right.x + right.width <= width, `${width}: right arrow is beside the text`);
      await shot(`long-${width}`);
    }

    // While a side panel is open, the arrows wait, like Back and Next.
    await previous.click();
    await showing("She opened");
    await page.setViewportSize({ width: 1400, height: 900 });
    await mode.getByRole("button", { name: "Ask AI", exact: true }).click();
    await page.locator(".reader-chat-panel").waitFor();
    assert.equal(await next.isDisabled(), await mode.getByRole("button", { name: "Next", exact: true }).isDisabled());
    await shot("panel");

    // Phones and tablets keep the sentence at full width.
    await page.setViewportSize({ width: 390, height: 844 });
    await previous.waitFor({ state: "hidden" });
    assert.equal(await next.isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
});
