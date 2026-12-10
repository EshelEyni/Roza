import type { StoryKind } from "../../../../shared/types/books";
import type { StoryMapData, StoryMapEdit, StoryMapSelection } from "./storyMapData";

// The Story Map can move its details panel ("Book at a Glance") to a second window.
// The main window keeps the only copy of the book and the only save queue. The
// pop-out window is a remote view: it shows what the main window sends and sends
// back named actions. Both windows share the origin, so a BroadcastChannel joins them.

/** The pop-out window's route. Electron opens only this path inside the app. */
export const storyMapPanelPath = "/story-map-panel/";
export const storyMapChannelName = (bookId: string) => `roza-storymap:${bookId}`;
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
  | { type: "focusLane"; key: string }
  | { type: "closePanel" }
  | { type: "flush" }
  | { type: "openChapter"; chapterId: string }
  | { type: "openEntity"; kind: StoryKind; entityId: string };

/** Each message names the main window it belongs to, so two open studios never mix. */
export type StoryMapMessage =
  | { owner: string; from: "main"; type: "state"; state: StoryMapPanelState }
  | { owner: string; from: "main"; type: "close" }
  | { owner: string; from: "panel"; type: "ready" }
  | { owner: string; from: "panel"; type: "closed" }
  | { owner: string; from: "panel"; type: "action"; action: StoryMapAction };

export function openStoryMapChannel(bookId: string): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(storyMapChannelName(bookId));
  } catch {
    return null;
  }
}

// Where the pop-out window was last, so it opens on the second screen again.
const boundsKey = "roza:studio:storymap-panel-bounds";
export type WindowBounds = { left: number; top: number; width: number; height: number };

export function readPanelBounds(): WindowBounds | null {
  try {
    const value = JSON.parse(localStorage.getItem(boundsKey) || "null");
    const fields = ["left", "top", "width", "height"] as const;
    if (!value || fields.some(field => !Number.isFinite(value[field]))) return null;
    if (value.width < 280 || value.height < 240) return null;
    return { left: value.left, top: value.top, width: value.width, height: value.height };
  } catch {
    return null;
  }
}

export function savePanelBounds(bounds: WindowBounds) {
  try {
    localStorage.setItem(boundsKey, JSON.stringify(bounds));
  } catch {
    /* Preferences are optional. */
  }
}

/** The window.open features string: the saved size and position, or a default size. */
export function panelWindowFeatures(bounds = readPanelBounds()) {
  const { left, top, width, height } = bounds ?? { width: 460, height: 820 };
  const parts = [`width=${Math.round(width)}`, `height=${Math.round(height)}`];
  if (left !== undefined && top !== undefined) parts.push(`left=${Math.round(left)}`, `top=${Math.round(top)}`);
  return parts.join(",");
}
