const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("../frontend/node_modules/typescript");
require.extensions[".ts"] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    file,
  );
const {
  DraftStore,
} = require("../frontend/src/components/WritingStudio/draftStore.ts");
const {
  manuscriptHtml,
  words,
} = require("../frontend/src/components/WritingStudio/manuscript.ts");
const book = () => ({
  id: "book",
  userId: "owner",
  name: "Novel",
  updatedAt: "2026-01-01T00:00:00.000Z",
  chapters: [],
  characters: [],
  themes: [],
  plotlines: [],
  notes: [],
});
const storage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) || null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
};
test("defaults without writing and resolves goals independently for each book", async () => {
  const mem = storage();
  const calls = [];
  const save = async snapshot => { calls.push(snapshot); return snapshot; };
  mem.setItem("roza:studio:owner:other:goal", "12345");
  const first = new DraftStore(book(), save, mem);
  const other = new DraftStore({ ...book(), id: "other", wordGoal: 92_000 }, save, mem);
  first.migrateWordGoal();
  other.migrateWordGoal();
  await first.flush();
  await other.flush();
  assert.equal(first.wordGoal, 50_000);
  assert.equal(other.wordGoal, 92_000);
  assert.equal(calls.length, 0);
});

test("keeps a legacy goal until the server confirms it and does not migrate again", async () => {
  const key = "roza:studio:owner:book:goal";
  const mem = storage();
  mem.setItem(key, "73500");
  const calls = [];
  const store = new DraftStore(book(), async snapshot => {
    calls.push(snapshot);
    if (calls.length === 1) throw new Error("offline");
    return snapshot;
  }, mem);
  assert.equal(store.wordGoal, 73_500);
  store.migrateWordGoal();
  await store.flush();
  assert.equal(mem.getItem(key), "73500");
  assert.equal(store.state, "error");
  await store.flush();
  assert.equal(mem.getItem(key), null);
  assert.equal(calls[1].wordGoal, 73_500);
  store.migrateWordGoal();
  await store.flush();
  assert.equal(calls.length, 2);
});

test("the next save sends only the latest valid goal from consecutive edits", async () => {
  const calls = [];
  const store = new DraftStore(book(), async snapshot => {
    calls.push(snapshot);
    return snapshot;
  }, storage());
  store.setWordGoal(7);
  store.setWordGoal(75_000);
  store.setWordGoal(10_000_001);
  assert.equal(calls.length, 0);
  await store.flush();
  assert.deepEqual(calls.map(snapshot => snapshot.wordGoal), [75_000]);
});

test("serializes delayed saves and carries edits made while saving into the next request", async () => {
  const calls = [];
  let release;
  const mem = storage();
  let active = 0,
    max = 0;
  const store = new DraftStore(
    book(),
    async (snapshot) => {
      active++;
      max = Math.max(max, active);
      calls.push(snapshot);
      if (calls.length === 1)
        await new Promise((resolve) => (release = resolve));
      active--;
      return {
        ...snapshot,
        updatedAt: `2026-01-01T00:00:0${calls.length}.000Z`,
      };
    },
    mem,
  );
  store.edit((b) => ({ ...b, name: "First edit" }));
  const pending = store.flush();
  store.edit((b) => ({ ...b, name: "Latest edit" }));
  release();
  await pending;
  assert.equal(max, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].name, "Latest edit");
  assert.equal(calls[1].updatedAt, "2026-01-01T00:00:01.000Z");
  assert.equal(store.book.name, "Latest edit");
  assert.equal(store.state, "saved");
  assert.equal(mem.getItem(store.key), null);
  store.dispose();
});
test("failed save preserves latest draft and retries explicitly", async () => {
  let fail = true;
  const mem = storage();
  const store = new DraftStore(
    book(),
    async (b) => {
      if (fail) throw Error("offline");
      return { ...b, updatedAt: "new" };
    },
    mem,
  );
  store.edit((b) => ({ ...b, name: "Keep me" }));
  await store.flush();
  assert.equal(store.state, "error");
  assert.equal(JSON.parse(mem.getItem(store.key)).book.name, "Keep me");
  store.edit((b) => ({ ...b, name: "More writing" }));
  fail = false;
  await store.flush();
  assert.equal(store.state, "saved");
  assert.equal(store.book.name, "More writing");
  store.dispose();
});
test("recovery is explicit and refuses to restore over a changed server version", async () => {
  const mem = storage();
  const first = new DraftStore(book(), async (b) => b, mem);
  first.edit((b) => ({ ...b, name: "Recovered" }));
  first.dispose();
  const recovered = new DraftStore(book(), async (b) => b, mem);
  assert.ok(recovered.recovery);
  assert.equal(recovered.book.name, "Novel");
  recovered.restore();
  assert.equal(recovered.book.name, "Recovered");
  recovered.dispose();
  const conflicting = new DraftStore(
    { ...book(), updatedAt: "changed" },
    async (b) => b,
    mem,
  );
  assert.equal(conflicting.canRestore(), false);
  conflicting.restore();
  assert.equal(conflicting.book.name, "Novel");
  assert.ok(conflicting.recovery);
  conflicting.dispose();
});
test("navigation disposal retains unsent edits; storage failure is visible", () => {
  const mem = storage();
  const store = new DraftStore(book(), async (b) => b, mem);
  store.edit((b) => ({ ...b, name: "Leaving" }));
  store.dispose();
  assert.equal(JSON.parse(mem.getItem(store.key)).book.name, "Leaving");
  const full = new DraftStore(book(), async (b) => b, {
    getItem: () => null,
    setItem: () => {
      throw Error("quota");
    },
    removeItem: () => {},
  });
  full.edit((b) => ({ ...b, name: "Keep open" }));
  assert.equal(full.storageError, true);
  assert.equal(full.dirty, true);
  full.dispose();
});
test("word count joins marked leaves; export preserves structure, escapes HTML and excludes archived chapters", () => {
  const text = [
    {
      type: "paragraph",
      children: [{ text: "hel", bold: true }, { text: "lo world" }],
    },
    {
      type: "bulleted-list",
      children: [
        { type: "list-item", children: [{ text: "third word", italic: true }] },
      ],
    },
  ];
  assert.equal(words(text), 4);
  const html = manuscriptHtml({
    ...book(),
    name: "<script>bad</script>",
    chapters: [
      { name: "First", text },
      { name: "Hidden", text, isArchived: true },
      { name: "Last", text },
    ],
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("<strong>hel</strong>"));
  assert.ok(html.includes("<ul><li><em>third word</em></li></ul>"));
  assert.ok(!html.includes("Hidden"));
  assert.ok(html.indexOf("First") < html.indexOf("Last"));
});
test("a late save acknowledgement does not erase a newer recovery draft from another instance", async () => {
  const mem = storage();
  let release;
  const store = new DraftStore(
    book(),
    async (b) => {
      await new Promise((resolve) => (release = resolve));
      return { ...b, updatedAt: "confirmed" };
    },
    mem,
  );
  store.edit((b) => ({ ...b, name: "Older instance" }));
  const saving = store.flush();
  const newer = JSON.stringify({
    book: { ...book(), name: "Newer instance" },
    base: book().updatedAt,
    owner: "another",
    revision: 1,
  });
  mem.setItem(store.key, newer);
  release();
  await saving;
  assert.equal(mem.getItem(store.key), newer);
  store.dispose();
});

test("preview renderer preserves formatting and escapes manuscript HTML", () => {
  const { richTextHtml } = require("../frontend/src/components/WritingStudio/manuscript.ts");
  const html = richTextHtml([
    { type: "heading-one", align: "center", children: [{ text: "A <new> beginning", bold: true }] },
    { type: "block-quote", children: [{ text: "<script>alert(1)</script>", italic: true, underline: true }] },
  ]);
  assert.match(html, /<h2 style="text-align:center"><strong>A &lt;new&gt; beginning<\/strong><\/h2>/);
  assert.match(html, /<blockquote><u><em>&lt;script&gt;/);
  assert.ok(!html.includes("<script>"));
});

test("studio theme references resolve to application palette tokens", () => {
  const css = fs.readFileSync(
    path.join(
      __dirname,
      "../frontend/src/components/WritingStudio/writingStudio.css",
    ),
    "utf8",
  );
  const palette = require("../frontend/tailwind.config.cjs").theme.extend
    .colors;
  const referenced = [...css.matchAll(/theme\("colors\.([^"]+)"\)/g)].map(
    (match) => match[1],
  );
  assert.ok(referenced.length > 15);
  for (const token of referenced)
    assert.ok(palette[token], `Missing app color: ${token}`);
});

test("sends book language changes and leaves older manuscripts untouched until selected", () => {
  const { diffBook } = require("../frontend/src/components/WritingStudio/bookChanges.ts");
  const base = book();
  const hebrew = { ...base, language: "he" };

  assert.deepEqual(diffBook(base, base), []);
  assert.deepEqual(diffBook(base, hebrew), [{ type: "book", set: { language: "he" } }]);
  assert.deepEqual(diffBook(hebrew, { ...hebrew, language: "en" }), [{ type: "book", set: { language: "en" } }]);
});

test("version menus use localized draft counts and keep author-supplied draft names", () => {
  const { studioTranslator } = require("../frontend/src/components/WritingStudio/studioLanguage.ts");
  const { draftDisplayName } = require("../frontend/src/components/WritingStudio/chapterDrafts.ts");
  const en = studioTranslator("en");
  const he = studioTranslator("he");

  assert.equal(en("{0} drafts", 0), "0 drafts");
  assert.equal(he("{0} drafts", 0), "0 טיוטות");
  assert.equal(he("{0} draft", 1), "טיוטה אחת");
  assert.equal(he("{0} drafts", 2), "2 טיוטות");
  assert.equal(draftDisplayName({ name: "My first draft" }, he("Main backup")), "My first draft");
});

test("story map flags the longest silence between a thread's first and last chapter", () => {
  const { findLongestGap } = require("../frontend/src/components/WritingStudio/storyMapModel.ts");
  const at = (...chapters) => Array.from({ length: 12 }, (_, i) => chapters.includes(i));
  assert.deepEqual(findLongestGap(at(1, 8), 4), { from: 2, to: 7 });
  assert.equal(findLongestGap(at(1, 4, 7), 4), null);
  // Starting late or ending early is not a silence.
  assert.equal(findLongestGap(at(9, 10), 4), null);
  assert.equal(findLongestGap(at(0), 4), null);
  assert.deepEqual(findLongestGap(at(0, 5, 11), 4), { from: 6, to: 10 });
});

test("adopting a newer server version keeps unsaved edits and saves them against it", async () => {
  const calls = [];
  const save = async snapshot => {
    calls.push(snapshot);
    return { ...snapshot, updatedAt: "2026-03-01T00:00:00.000Z" };
  };
  const store = new DraftStore(book(), save, storage());
  await store.hold();
  store.edit(b => ({ ...b, name: "Mine" }));
  await store.flush();
  assert.equal(calls.length, 0, "no save while held");
  const server = { ...book(), updatedAt: "2026-02-01T00:00:00.000Z", notes: [{ id: "n", name: "Approved" }] };
  store.adopt(server, { ...server, name: "Mine" });
  assert.equal(store.version, "2026-02-01T00:00:00.000Z");
  await store.flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].updatedAt, "2026-02-01T00:00:00.000Z");
  assert.equal(calls[0].name, "Mine");
  assert.equal(store.dirty, false);
});

test("adopting a server version with no local edits clears a stale-save error", async () => {
  const save = async () => {
    throw new Error("This manuscript changed in another session.");
  };
  const store = new DraftStore(book(), save, storage());
  store.edit(b => ({ ...b, name: "Same" }));
  await store.flush();
  assert.equal(store.state, "error");
  const server = { ...book(), name: "Same", updatedAt: "2026-02-01T00:00:00.000Z" };
  store.adopt(server, structuredClone(server));
  assert.equal(store.state, "saved");
  assert.equal(store.dirty, false);
  assert.equal(store.error, "");
});
