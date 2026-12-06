// Focused editing: edit a chapter one sentence or one paragraph at a time.
// Pure helpers with no imports, so the Node tests can load this file alone.

export type FocusMode = "sentence" | "paragraph";
export type Span = { start: number; end: number };
/** A piece of the chapter: block-local offsets into one manuscript line. */
export type FocusPiece = { block: number; start: number; end: number };
/** A position in the chapter: a manuscript line and an offset in its text. */
export type FocusPosition = { block: number; offset: number };

/** Empty lines and scene breaks ("* * *", "***", "---", "###") are skipped. */
export function isSkippedLine(text: string) {
  const trimmed = text.trim();
  return !trimmed || /^(?:[*#~–—-]\s*){3,}$/u.test(trimmed);
}

/** Splits manuscript lines into sentences or paragraphs, in document order. */
export function focusPieces(
  blocks: readonly string[],
  mode: FocusMode,
  sentences: (text: string) => Span[],
): FocusPiece[] {
  const pieces: FocusPiece[] = [];
  blocks.forEach((text, block) => {
    if (isSkippedLine(text)) return;
    if (mode === "paragraph") {
      const start = text.length - text.trimStart().length;
      pieces.push({ block, start, end: text.trimEnd().length });
      return;
    }
    for (const span of sentences(text))
      if (text.slice(span.start, span.end).trim()) pieces.push({ block, ...span });
  });
  return pieces;
}

const before = (a: FocusPosition, b: FocusPosition) =>
  a.block < b.block || (a.block === b.block && a.offset < b.offset);

/** The piece that holds a position, or the next piece after it. */
export function pieceIndexAt(pieces: readonly FocusPiece[], at: FocusPosition) {
  if (!pieces.length) return -1;
  const index = pieces.findIndex((piece) => before(at, { block: piece.block, offset: piece.end }));
  return index === -1 ? pieces.length - 1 : index;
}

/** Whole pieces before and after marked text that may cover parts of several pieces. */
export function markedNeighbours(
  pieces: readonly FocusPiece[],
  start: FocusPosition,
  end: FocusPosition,
) {
  let previous = -1;
  pieces.forEach((piece, index) => {
    if (!before(start, { block: piece.block, offset: piece.end })) previous = index;
  });
  const next = pieces.findIndex((piece) => !before({ block: piece.block, offset: piece.start }, end));
  return { previous, next };
}

/**
 * The text to remove when a sentence or marked span is deleted from one line:
 * the span plus the spaces that separated it from its neighbours.
 */
export function deletionSpan(text: string, start: number, end: number) {
  let from = start,
    to = end;
  while (to < text.length && /[\t ]/.test(text[to])) to++;
  if (to === text.length) while (from > 0 && /[\t ]/.test(text[from - 1])) from--;
  return { start: from, end: to, emptiesLine: !(text.slice(0, from) + text.slice(to)).trim() };
}

export type FocusKey = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
};
export type FocusCommand = "previous" | "next" | "saveAndNext" | "revert";

/**
 * Ctrl/Cmd+Left and Ctrl/Cmd+Right follow the reading direction, like the arrow buttons.
 * Ctrl/Cmd+Enter saves and goes to the next piece. Escape drops unsaved changes.
 */
export function focusCommand(event: FocusKey, rtl: boolean): FocusCommand | undefined {
  if (event.isComposing) return;
  const command = event.ctrlKey || event.metaKey;
  if (event.key === "Escape" && !command && !event.altKey && !event.shiftKey) return "revert";
  if (!command || event.altKey || event.shiftKey) return;
  if (event.key === "Enter") return "saveAndNext";
  if (event.key === "ArrowLeft") return rtl ? "next" : "previous";
  if (event.key === "ArrowRight") return rtl ? "previous" : "next";
}

/** Reads a remembered position from storage; anything malformed is ignored. */
export function parseFocusPosition(raw: string | null): FocusPosition | undefined {
  if (!raw) return;
  try {
    const value = JSON.parse(raw) as Partial<FocusPosition>;
    if (Number.isInteger(value.block) && Number.isInteger(value.offset) &&
        value.block! >= 0 && value.offset! >= 0) return { block: value.block!, offset: value.offset! };
  } catch {
    /* Ignore an old or broken value. */
  }
}
