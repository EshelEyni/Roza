const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Focused editing: Sentence and Paragraph modes in the Writing Studio.
function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const loaded = { exports: {} };
  new Function('module', 'exports', outputText)(loaded, loaded.exports);
  return loaded.exports;
}
const pieces = load('components/WritingStudio/focusedEditingPieces.ts');
const { readerSentenceSpans } = load('services/readerSentenceSpans.ts');
const { focusPieces, pieceIndexAt, markedNeighbours, deletionSpan, focusCommand, parseFocusPosition, isSkippedLine } = pieces;

const chapter = [
  'Mr. Abernathy reached the harbor before dawn. He carried a ledger.',
  '"You\'re early," said Dr. Hale. She did not look up.',
  '',
  '* * *',
  'Wait... was that a light? Something moved.',
];
const text = (piece) => chapter[piece.block].slice(piece.start, piece.end);

test('sentence mode splits lines into sentences and skips empty lines and scene breaks', () => {
  const found = focusPieces(chapter, 'sentence', (line) => readerSentenceSpans(line, 'en')).map(text);
  assert.ok(found.includes('Mr. Abernathy reached the harbor before dawn.'), found.join(' | '));
  assert.ok(found.includes('"You\'re early," said Dr. Hale.'), found.join(' | '));
  assert.ok(!found.some((sentence) => sentence.includes('* * *')));
  assert.ok(!found.some((sentence) => !sentence.trim()));
});

test('paragraph mode gives one trimmed piece per line with text', () => {
  const found = focusPieces(['  First line.  ', '', '***', 'Second.'], 'paragraph', () => []);
  assert.deepEqual(found, [{ block: 0, start: 2, end: 13 }, { block: 3, start: 0, end: 7 }]);
});

test('Hebrew lines split into sentences too', () => {
  const found = focusPieces(['מר כהן הגיע לנמל. הוא נשא פנקס ישן.'], 'sentence', (line) => readerSentenceSpans(line, 'he'));
  assert.equal(found.length, 2);
});

test('scene breaks and blank lines are skipped', () => {
  for (const line of ['', '   ', '* * *', '***', '---', '# # #', '———']) assert.equal(isSkippedLine(line), true, line);
  for (const line of ['A line.', '**bold**', '- item']) assert.equal(isSkippedLine(line), false, line);
});

const list = [
  { block: 0, start: 0, end: 10 }, { block: 0, start: 11, end: 20 }, { block: 2, start: 0, end: 5 },
];

test('a position finds the piece that holds it, or the next one', () => {
  assert.equal(pieceIndexAt(list, { block: 0, offset: 0 }), 0);
  assert.equal(pieceIndexAt(list, { block: 0, offset: 10 }), 1);
  assert.equal(pieceIndexAt(list, { block: 0, offset: 15 }), 1);
  assert.equal(pieceIndexAt(list, { block: 1, offset: 0 }), 2);
  assert.equal(pieceIndexAt(list, { block: 9, offset: 0 }), 2);
  assert.equal(pieceIndexAt([], { block: 0, offset: 0 }), -1);
});

test('marked text steps to the whole pieces around it', () => {
  assert.deepEqual(markedNeighbours(list, { block: 0, offset: 12 }, { block: 0, offset: 15 }), { previous: 0, next: 2 });
  assert.deepEqual(markedNeighbours(list, { block: 0, offset: 0 }, { block: 2, offset: 5 }), { previous: -1, next: -1 });
});

test('deleting a sentence also removes the space that separated it', () => {
  const line = 'One. Two. Three.';
  assert.deepEqual(deletionSpan(line, 5, 9), { start: 5, end: 10, emptiesLine: false });
  assert.deepEqual(deletionSpan(line, 10, 16), { start: 9, end: 16, emptiesLine: false });
  assert.deepEqual(deletionSpan('Only.', 0, 5), { start: 0, end: 5, emptiesLine: true });
});

const key = (overrides) => ({ key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...overrides });

test('Ctrl+Left and Ctrl+Right move, following the reading direction', () => {
  assert.equal(focusCommand(key({ key: 'ArrowRight', ctrlKey: true }), false), 'next');
  assert.equal(focusCommand(key({ key: 'ArrowLeft', ctrlKey: true }), false), 'previous');
  assert.equal(focusCommand(key({ key: 'ArrowLeft', ctrlKey: true }), true), 'next');
  assert.equal(focusCommand(key({ key: 'ArrowRight', metaKey: true }), true), 'previous');
  assert.equal(focusCommand(key({ key: 'Enter', ctrlKey: true }), false), 'saveAndNext');
  assert.equal(focusCommand(key({ key: 'Escape' }), false), 'revert');
});

test('other keys keep their normal behaviour', () => {
  assert.equal(focusCommand(key({ key: 'ArrowRight' }), false), undefined);
  assert.equal(focusCommand(key({ key: 'ArrowRight', ctrlKey: true, shiftKey: true }), false), undefined);
  assert.equal(focusCommand(key({ key: 'ArrowUp', altKey: true }), false), undefined);
  assert.equal(focusCommand(key({ key: 'Enter' }), false), undefined);
  assert.equal(focusCommand(key({ key: 'ArrowRight', ctrlKey: true, isComposing: true }), false), undefined);
});

test('a remembered position is read back, and broken values are ignored', () => {
  assert.deepEqual(parseFocusPosition('{"block":3,"offset":12}'), { block: 3, offset: 12 });
  for (const raw of [null, '', 'nope', '{"block":-1,"offset":0}', '{"block":1.5,"offset":0}', '{}'])
    assert.equal(parseFocusPosition(raw), undefined, String(raw));
});
