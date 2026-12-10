import type {
  Book,
  ChapterLink,
  ChapterPlanning,
  SlateCustomElement,
  StoryKind,
} from "../../../../shared/types/books";
import { plainText, words } from "./manuscript";
import {
  findLongestGap,
  plotlineFallbackColors,
  storyMapGapThreshold,
  type StoryMapGap,
} from "./storyMapModel";

/**
 * What the Story Map details panel needs from the book. The pop-out window gets
 * only this, not the chapter text, so each update it receives stays small.
 */
export type StoryMapChapter = {
  id: string;
  name: string;
  description: SlateCustomElement[];
  /** The summary as plain text. Empty when the chapter has no summary. */
  summary: string;
  words: number;
  planning?: ChapterPlanning;
};
export type StoryMapEntity = { id: string; name: string; color?: string; description: string };
export type StoryMapData = {
  bookId: string;
  chapters: StoryMapChapter[];
} & Record<StoryKind, StoryMapEntity[]>;

export type Lane = {
  kind: StoryKind;
  id: string;
  name: string;
  color: string;
  description: string;
  links: (ChapterLink | undefined)[];
  count: number;
  gap: StoryMapGap | null;
};
/** A selected chapter, and the row (thread) it was selected from, if any. */
export type StoryMapSelection = {
  chapterId: string;
  kind?: StoryKind;
  entityId?: string;
  /** Open the summary editor when the panel shows this chapter (a new chapter). */
  editSummary?: boolean;
};

export const laneOrder: StoryKind[] = ["plotlines", "themes", "characters"];
export const groupLabels: Record<StoryKind, string> = {
  plotlines: "Plotlines",
  themes: "Themes",
  characters: "Characters",
};
export const kindLabels: Record<StoryKind, string> = {
  plotlines: "Plotline",
  themes: "Theme",
  characters: "Character",
};
export { storyMapGapThreshold };

// Counting words is the slow part. A chapter's text array only changes when its text changes.
const wordCounts = new WeakMap<object, number>();
function countWords(text: SlateCustomElement[] | undefined) {
  if (!text) return 0;
  let count = wordCounts.get(text);
  if (count === undefined) {
    count = words(text);
    wordCounts.set(text, count);
  }
  return count;
}

export function storyMapData(book: Book): StoryMapData {
  const entities = (kind: StoryKind) =>
    book[kind]
      .filter(entity => !entity.isArchived)
      .map(entity => ({
        id: entity.id,
        name: entity.name || "",
        color: "color" in entity ? entity.color : undefined,
        description: plainText(entity.description).trim(),
      }));
  return {
    bookId: book.id,
    chapters: book.chapters
      .filter(chapter => !chapter.isArchived)
      .map(chapter => ({
        id: chapter.id,
        name: chapter.name || "",
        description: chapter.description,
        summary: plainText(chapter.description).trim(),
        words: countWords(chapter.text),
        planning: chapter.planning,
      })),
    plotlines: entities("plotlines"),
    themes: entities("themes"),
    characters: entities("characters"),
  };
}

type Translate = (text: string, ...values: (string | number)[]) => string;

/** One row per plotline, theme and character, with its link to each chapter. */
export function storyMapLanes(data: StoryMapData, t: Translate): Record<StoryKind, Lane[]> {
  const result: Record<StoryKind, Lane[]> = { plotlines: [], themes: [], characters: [] };
  for (const kind of laneOrder) {
    data[kind].forEach((entity, index) => {
      const links = data.chapters.map(c => c.planning?.[kind]?.find(l => l.entityId === entity.id));
      const color =
        entity.color ||
        (kind === "plotlines"
          ? plotlineFallbackColors[index % plotlineFallbackColors.length]
          : kind === "themes"
            ? "var(--ws-brand)"
            : "var(--ws-muted)");
      result[kind].push({
        kind,
        id: entity.id,
        name: entity.name.trim() || t("Untitled {0}", index + 1),
        color,
        description: entity.description,
        links,
        count: links.filter(Boolean).length,
        gap: findLongestGap(links.map(Boolean), storyMapGapThreshold),
      });
    });
  }
  return result;
}

/** Edits the details panel can make. The window that owns the book applies them. */
export type StoryMapEdit =
  | { type: "setSummary"; chapterId: string; description: SlateCustomElement[] }
  | { type: "setBeat"; chapterId: string; kind: StoryKind; entityId: string; note: string }
  | { type: "removeBeat"; chapterId: string; kind: StoryKind; entityId: string }
  | { type: "moveChapter"; chapterId: string; offset: -1 | 1 };

const emptyPlanning = (): ChapterPlanning => ({ themes: [], plotlines: [], characters: [] });

/** Applies a panel edit to the book. Unknown chapters and moves past the ends change nothing. */
export function applyStoryMapEdit(book: Book, edit: StoryMapEdit): Book {
  const changeChapter = (change: (planning: ChapterPlanning) => ChapterPlanning) => ({
    ...book,
    chapters: book.chapters.map(c =>
      c.id === edit.chapterId ? { ...c, planning: change(c.planning || emptyPlanning()) } : c,
    ),
  });
  switch (edit.type) {
    case "setSummary":
      return {
        ...book,
        chapters: book.chapters.map(c => (c.id === edit.chapterId ? { ...c, description: edit.description } : c)),
      };
    case "setBeat":
      return changeChapter(planning => {
        const links = planning[edit.kind] || [];
        return {
          ...planning,
          [edit.kind]: links.some(l => l.entityId === edit.entityId)
            ? links.map(l => (l.entityId === edit.entityId ? { ...l, note: edit.note } : l))
            : [...links, { entityId: edit.entityId, note: edit.note }],
        };
      });
    case "removeBeat":
      return changeChapter(planning => ({
        ...planning,
        [edit.kind]: (planning[edit.kind] || []).filter(l => l.entityId !== edit.entityId),
      }));
    case "moveChapter": {
      const chapters = book.chapters.filter(c => !c.isArchived);
      const from = chapters.findIndex(c => c.id === edit.chapterId);
      const to = from + edit.offset;
      if (from < 0 || to < 0 || to >= chapters.length) return book;
      const [moved] = chapters.splice(from, 1);
      chapters.splice(to, 0, moved);
      return { ...book, chapters: [...chapters, ...book.chapters.filter(c => c.isArchived)] };
    }
  }
}
