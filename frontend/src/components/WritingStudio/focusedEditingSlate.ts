import { Editor, Element, Node, Path, Point, Range, Text } from "slate";
import { manuscriptLines } from "./annotations";
import type { FocusPiece, FocusPosition } from "./focusedEditingPieces";

// Slate glue for Focused editing: manuscript lines, offsets and points.
export type Line = { path: Path; text: string };
export type Leaf = { text: string; bold?: boolean; italic?: boolean; underline?: boolean };

export const lines = (editor: Editor): Line[] =>
  manuscriptLines(editor).map(([, path]) => ({ path, text: Editor.string(editor, path) }));

/** The Slate point at a character offset of a manuscript line. */
export function linePoint(editor: Editor, path: Path, offset: number): Point {
  let start = 0;
  let last: Point = Editor.start(editor, path);
  for (const [leaf, leafPath] of Editor.nodes<Text>(editor, { at: path, match: Text.isText })) {
    const end = start + leaf.text.length;
    if (offset <= end) return { path: leafPath, offset: offset - start };
    last = { path: leafPath, offset: leaf.text.length };
    start = end;
  }
  return last;
}

/** The manuscript line and offset of a Slate point. */
export function position(editor: Editor, all: Line[], point: Point): FocusPosition {
  const block = all.findIndex((line) => Path.isAncestor(line.path, point.path));
  if (block === -1) {
    const after = all.findIndex((line) => Path.isAfter(line.path, point.path));
    return after === -1 ? { block: all.length - 1, offset: Infinity } : { block: after, offset: 0 };
  }
  const start = Editor.start(editor, all[block].path);
  return { block, offset: Editor.string(editor, { anchor: start, focus: point }).length };
}

/** A remembered position as a Slate point, if the chapter still has that line. */
export function focusPoint(editor: Editor, at: FocusPosition): Point | undefined {
  const line = lines(editor)[at.block];
  return line && linePoint(editor, line.path, Math.min(at.offset, line.text.length));
}

export const pieceRange = (editor: Editor, all: Line[], piece: FocusPiece): Range => ({
  anchor: linePoint(editor, all[piece.block].path, piece.start),
  focus: linePoint(editor, all[piece.block].path, piece.end),
});

/** Text leaves with their marks; separate lines become "\n". */
export function rangeLeaves(editor: Editor, range: Range): Leaf[] {
  const leaves: Leaf[] = [];
  let block: string | undefined;
  for (const [node, path] of Node.texts(editor)) {
    const part = Range.intersection(range, Editor.range(editor, path));
    if (!part) continue;
    const owner = Editor.above(editor, {
      at: path,
      match: (n) => Element.isElement(n) && Editor.isBlock(editor, n),
      mode: "lowest",
    })?.[1].join(".");
    if (block !== undefined && owner !== block) leaves.push({ text: "\n" });
    block = owner;
    const [start, end] = Range.edges(part);
    const text = node.text.slice(start.offset, end.offset);
    if (text) leaves.push({ text, bold: node.bold, italic: node.italic, underline: node.underline });
  }
  return leaves;
}
