const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const frontend = path.resolve(__dirname, "../frontend");
const now = new Date("2026-12-10T12:00:00Z");
const minute = 60_000;
const day = 1440 * minute;

function ticket(number, project, status, priority, age) {
  return {
    id: String(number), number, title: "Ticket " + number, project, status, priority,
    scope: "", repository: "", markdown: "", attachments: [], deletedAt: null,
    updatedAt: now.toISOString(), createdAt: age === null ? null : new Date(now - age).toISOString(),
  };
}

test("Dev Board combines filters and remembers the live card date format", { timeout: 90_000 }, async () => {
  const { createServer } = await import(pathToFileURL(path.join(frontend, "node_modules/vite/dist/node/index.js")));
  const cwd = process.cwd();
  let server, browser;
  try {
    process.chdir(frontend);
    server = await createServer({
      mode: "desktop", cacheDir: process.env.ROZA_TEST_VITE_CACHE,
      server: { host: "127.0.0.1", port: 0, strictPort: false },
    });
    await server.listen();
    browser = await chromium.launch({ executablePath: process.env.ROZA_TEST_BROWSER });
    const page = await browser.newPage({ timezoneId: "UTC", viewport: { width: 390, height: 844 } });
    await page.clock.install({ time: now });
    const tickets = [
      ticket(1, "App", "In progress", "Critical", 0),
      ticket(2, "App", "WIP", "Low", day),
      ticket(3, "App", "Open", "High", 21 * day),
      ticket(4, "Books", "WIP", "High", 183 * day),
      ticket(62, "Books", "Open", "Medium", null),
      { ...ticket(5, "Archived project", "Done", "High", day), deletedAt: now.toISOString() },
    ];
    const user = { id: "507f1f77bcf86cd799439012", username: "Admin", language: "en", roles: ["admin"] };
    await page.route("**/api/**", route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === "/api/dev-board" && route.request().method() === "POST") {
        const draft = route.request().postDataJSON();
        const saved = draft.id ? tickets.find(row => row.id === draft.id) : ticket(99, "General", "Open", "Medium", 0);
        Object.assign(saved, draft);
        if (!draft.id) tickets.push(saved);
        return route.fulfill({ json: tickets, headers: draft.id ? {} : { "X-Created-Ticket-Id": saved.id } });
      }
      const json = pathname === "/api/dev-board" ? tickets : { status: "success", data: pathname.startsWith("/api/auth/") ? user : [] };
      return route.fulfill({ json });
    });

    await page.goto("http://127.0.0.1:" + server.httpServer.address().port + "/dev-board");
    const card = number => page.locator(".card").filter({ has: page.getByRole("heading", { name: "Ticket " + number, exact: true }) });
    const date = number => card(number).locator("time");
    await date(1).waitFor();
    assert.deepEqual(await page.locator(".card time").allTextContents(), ["just now", "yesterday", "3 weeks ago", "6 months ago"]);
    assert.equal(await card(62).locator("time").count(), 0);
    assert.equal(await card(1).locator(".ticketDate").getAttribute("title"), "10.12.2026");
    await date(1).click();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    assert.equal(await date(3).textContent(), "19.11.2026");
    assert.equal(await card(3).locator(".ticketDate").getAttribute("title"), "3 weeks ago");
    await page.reload();
    assert.equal(await date(2).textContent(), "9.12.2026");
    await card(2).locator(".ticketDate").press("Enter");
    await page.clock.fastForward(minute);
    assert.equal(await date(1).textContent(), "1 minute ago");
    await card(1).getByRole("button", { name: "Ticket 1", exact: true }).click();
    await page.getByRole("dialog", { name: "Ticket 1", exact: true }).waitFor();
    const footer = page.getByRole("dialog").locator("footer");
    assert.deepEqual(await footer.getByRole("button").allTextContents(), ["Move to trash", "Copy Markdown", "Edit", "Done"]);
    await footer.getByRole("button", { name: "Done", exact: true }).click();
    assert.equal(await page.locator("dialog[open]").count(), 0);

    const filter = page.getByRole("button", { name: /^Filter/ });
    const panel = page.getByRole("group", { name: "Ticket filters" });
    async function choose(label, value) {
      await panel.getByRole("combobox", { name: label }).click();
      await panel.getByRole("option", { name: value, exact: true }).click();
    }
    await filter.click();
    await choose("Project", "App");
    assert.equal(await page.locator(".card").count(), 3);
    await choose("Status", "WIP");
    assert.equal(await page.locator(".card").count(), 2);
    await choose("Priority", "High");
    assert.equal(await filter.textContent(), "Filter · 3");
    assert.deepEqual(await page.locator(".card h3").allTextContents(), ["Ticket 1"]);
    await page.keyboard.press("Escape");
    assert.equal(await panel.count(), 0);
    const search = page.getByRole("searchbox");
    await search.fill("#62");
    await page.getByText("No tickets match your filters.").waitFor();
    await filter.click();
    await panel.getByRole("button", { name: "Clear" }).click();
    assert.equal(await filter.textContent(), "Filter");
    assert.deepEqual(await page.locator(".card h3").allTextContents(), ["Ticket 62"]);
    await search.fill("");
    assert.equal(await page.locator(".card").count(), 5);
    await page.getByRole("button", { name: /Trash 1/ }).click();
    await filter.click();
    await choose("Project", "Archived project");
    assert.deepEqual(await page.locator(".card h3").allTextContents(), ["Ticket 5"]);
    await page.getByRole("button", { name: "New ticket" }).click();
    await page.getByLabel("Ticket Markdown", { exact: true }).fill("# Created from dialog");
    await page.getByRole("button", { name: "Save ticket" }).click();
    const created = page.getByRole("dialog", { name: "Created from dialog", exact: true });
    await created.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Updated from dialog");
    await page.getByRole("button", { name: "Save ticket" }).click();
    await page.getByRole("dialog", { name: "Updated from dialog", exact: true }).getByRole("button", { name: "Done" }).click();
  } finally {
    await browser?.close();
    await server?.close();
    process.chdir(cwd);
  }
});
