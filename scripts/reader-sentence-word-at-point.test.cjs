const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("../frontend/node_modules/typescript");

const code = ts.transpileModule(
  fs.readFileSync(
    path.join(__dirname, "../frontend/src/services/readerSentenceGeometry.ts"),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  },
).outputText;
const geometry = {};
vm.runInNewContext(code, { exports: geometry });

// Two centered lines with large type, like the iPhone report:
// "…indoor plants that" / "people had then…"
const word = (index, left, right, top) => ({
  index,
  left,
  right,
  top,
  bottom: top + 40,
});
const lines = geometry.groupSentenceWordRects([
  word(0, 20, 120, 0),
  word(1, 135, 230, 0),
  word(2, 245, 320, 0),
  word(3, 60, 180, 62),
  word(4, 195, 250, 62),
  word(5, 265, 330, 62),
]);

test("a press on the first word of a line selects that word, not the previous line's last word", () => {
  assert.equal(geometry.sentenceWordAtPoint(lines, 70, 80), 3);
  assert.equal(geometry.sentenceWordAtPoint(lines, 62, 64), 3);
  assert.equal(geometry.sentenceWordAtPoint(lines, 175, 100), 3);
});

test("presses inside words map to that exact word", () => {
  assert.equal(geometry.sentenceWordAtPoint(lines, 300, 20), 2);
  assert.equal(geometry.sentenceWordAtPoint(lines, 200, 90), 4);
  assert.equal(geometry.sentenceWordAtPoint(lines, 21, 1), 0);
});

test("a press near a word edge picks the nearer word", () => {
  assert.equal(geometry.sentenceWordAtPoint(lines, 183, 80), 3);
  assert.equal(geometry.sentenceWordAtPoint(lines, 192, 80), 4);
});

test("presses off the words leave the native selection alone", () => {
  assert.equal(geometry.sentenceWordAtPoint(lines, 187, 80), -1);
  assert.equal(geometry.sentenceWordAtPoint(lines, 100, 51), -1);
  assert.equal(geometry.sentenceWordAtPoint(lines, 400, 20), -1);
  assert.equal(geometry.sentenceWordAtPoint([], 10, 10), -1);
});
