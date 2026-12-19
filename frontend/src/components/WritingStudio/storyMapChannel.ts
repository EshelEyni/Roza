import type { StoryKind } from "../../../../shared/types/books";
import type { StoryMapData, StoryMapEdit, StoryMapSelection } from "./storyMapData";
import type { ArrowKey } from "./storyMapKeys";

// The Story Map can move its details panel ("Book at a Glance") to a second window.
// popoutWindow.ts joins the two windows; this file says what they send each other.

/** The pop-out window's route. Electron opens this path inside the app. */
export const storyMapPanelPath = "/story-map-panel/";
export const storyMapChannelName = (bookId: string) => `roza-storymap:${bookId}`;
// Where the pop-out window was last.
export const storyMapBoundsKey = "roza:studio:storymap-panel-bounds";
export const storyMapZoomKey = "roza:studio:storymap-panel-zoom";
export function storyMapPanelUrl(bookId: string, owner: string) {
  return `${storyMapPanelPath}${encodeURIComponent(bookId)}?owner=${encodeURIComponent(owner)}`;
}

/** What the details panel shows. The main window sends it after every change. */
export type StoryMapPanelState = {
  data: StoryMapData;
  selection: StoryMapSelection | null;
  /** The row whose whole thread is shown ("plotlines:<id>"), when no chapter is selected. */
  focus: string | null;
  language: "en" | "he";
  dark: boolean;
  bookName: string;
};

/** Things the panel asks the main window to do. */
export type StoryMapAction =
  | { type: "edit"; edit: StoryMapEdit }
  | { type: "select"; chapterId: string; kind?: StoryKind; entityId?: string }
  | { type: "move"; key: ArrowKey }
  | { type: "focusLane"; key: string }
  | { type: "closePanel" }
  | { type: "flush" }
  | { type: "openChapter"; chapterId: string }
  | { type: "openEntity"; kind: StoryKind; entityId: string };
