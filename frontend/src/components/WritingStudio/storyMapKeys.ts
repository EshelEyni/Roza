import { useEffect, useRef } from "react";
import type { StoryKind } from "../../../../shared/types/books";
import type { StoryMapSelection } from "./storyMapData";

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** Where the author is on the map: a chapter, a highlighted row, both, or neither. */
export type StoryMapPlace = { selection: StoryMapSelection | null; focus: string | null };
type Row = { kind: StoryKind; id: string };

export const rowKey = (row: Row) => `${row.kind}:${row.id}`;

/**
 * Left and right go to another chapter and stay in the row. Up and down go to another
 * row and stay in the chapter. Above the first row are the chapter titles.
 */
export function moveOnStoryMap(
  { selection, focus }: StoryMapPlace,
  key: ArrowKey,
  chapterIds: string[],
  rows: Row[],
  rtl: boolean,
): StoryMapPlace {
  const cell = selection?.entityId ? `${selection.kind}:${selection.entityId}` : null;
  const at = (chapterId: string, row?: Row): StoryMapSelection =>
    ({ chapterId, kind: row?.kind, entityId: row?.id });
  const chapter = selection ? chapterIds.indexOf(selection.chapterId) : -1;

  if (key === "ArrowLeft" || key === "ArrowRight") {
    const step = (key === "ArrowRight") === rtl ? -1 : 1;
    // With only a row highlighted, start at its first chapter.
    const next = chapter < 0 ? 0 : chapter + step;
    if (!chapterIds[next]) return { selection, focus };
    const row = rows.find(r => rowKey(r) === (chapter < 0 ? focus : cell));
    return { selection: at(chapterIds[next], row), focus };
  }

  const current = rows.findIndex(r => rowKey(r) === (cell ?? focus));
  const next = current + (key === "ArrowDown" ? 1 : -1);
  const row = rows[next];
  if (!row) {
    // Up from the first row: the chapter's title.
    if (next === -1 && chapter >= 0) return { selection: at(selection!.chapterId), focus: null };
    return { selection, focus };
  }
  return {
    // A highlighted row with the chapter open beside it: only the highlight moves.
    selection: selection && (cell || !focus) ? at(selection.chapterId, row) : selection,
    focus: focus || !selection ? rowKey(row) : null,
  };
}

/** Arrow keys anywhere in the window, except where they already mean something else. */
export function useArrowKeys(onArrow: (key: ArrowKey) => void) {
  const latest = useRef(onArrow);
  latest.current = onArrow;
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!/^Arrow(Left|Right|Up|Down)$/.test(event.key)) return;
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable || target?.closest("input, textarea, select, [role='menu'], [role='listbox']")) return;
      if (document.querySelector("dialog[open], [aria-modal='true']")) return;
      event.preventDefault();
      latest.current(event.key as ArrowKey);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
}
