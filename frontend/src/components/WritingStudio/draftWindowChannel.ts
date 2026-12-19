import type {
  Chapter,
  ChapterAnnotation,
  ChapterDraft,
  SlateCustomElement,
} from "../../../../shared/types/books";
import type { SaveState } from "./draftStore";

// A draft can move to its own window. popoutWindow.ts joins the two windows; this
// file says what they send each other.

/** The draft window's route. Electron opens this path inside the app. */
export const draftWindowPath = "/draft-window/";
export const draftWindowChannelName = (bookId: string) => `roza-draft:${bookId}`;
export const draftWindowBoundsKey = "roza:studio:draft-window-bounds";
export function draftWindowUrl(bookId: string, owner: string) {
  return `${draftWindowPath}${encodeURIComponent(bookId)}?owner=${encodeURIComponent(owner)}`;
}

export type DraftChange = Partial<Pick<ChapterDraft, "name" | "summary" | "text" | "annotations">>;

/** What the draft window shows. */
export type DraftWindowState = {
  /**
   * Changes when the window must load `draft` again: another draft, or a newer
   * version from the server. Until then the window keeps its own text, so an
   * older copy never replaces what the author is typing.
   */
  version: string;
  draft: ChapterDraft;
  /** Main, for comparing. Its drafts carry names and dates only, no text. */
  chapter: Chapter;
  matchingMain: boolean;
  bookId: string;
  bookName: string;
  language: "en" | "he";
  dark: boolean;
  fontSize: string;
  saveState: SaveState;
  savedAt: number | null;
};

/** Things the draft window asks the main window to do. */
export type DraftWindowAction =
  | { type: "change"; version: string; change: DraftChange }
  | { type: "select"; draftId: string }
  | { type: "promote" }
  | { type: "delete" }
  | { type: "aiDraft"; text: SlateCustomElement[]; annotations: ChapterAnnotation[]; name: string }
  | { type: "bringBack" }
  | { type: "flush" };
