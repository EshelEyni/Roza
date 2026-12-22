import type { ReaderPassage } from "../../../shared/types/readerChat";
import type { ReaderPreferences } from "../../../shared/types/reader";
import type { ReaderChatCommands } from "../hooks/useReaderChat";
import type { ReaderChatWorkspaceState } from "./readerChatWorkspace";

// The AI conversations can move to their own window. popoutWindow.ts joins the two
// windows; this file says what they send each other. The reader keeps the only copy
// of the conversations and makes every request.

/** The AI window's route. Electron opens this path inside the app. */
export const chatWindowPath = "/ai-window/";
export const chatWindowChannelName = (bookId: string) => `roza-ai:${bookId}`;
export const chatWindowBoundsKey = "roza:reader:ai-window-bounds";
export function chatWindowUrl(bookId: string, owner: string) {
  return `${chatWindowPath}${encodeURIComponent(bookId)}?owner=${encodeURIComponent(owner)}`;
}

/** What the AI window shows. */
export type ReaderChatWindowState = {
  workspace: ReaderChatWorkspaceState;
  bookTitle: string;
  theme: ReaderPreferences["theme"];
  /** Keys of the quoted passages whose mark in the book is switched off. */
  hiddenMarks: string[];
};

/** The workspace commands that the AI window may run in the reader. */
export const chatWindowCommands = [
  "setHistory", "start", "open", "remove", "loadHistory", "selectTab", "closeTab", "reopenTab",
  "rememberScroll", "flush", "setPanelWidth", "focusGroup", "splitGroup", "mergeGroups",
  "moveTab", "moveToSide", "setGroupRatio",
] as const satisfies readonly (keyof ReaderChatCommands)[];
export type ChatWindowCommand = (typeof chatWindowCommands)[number];

/** Things the AI window asks the reader to do. */
export type ReaderChatWindowAction =
  | { type: "command"; name: ChatWindowCommand; args: unknown[] }
  | { type: "draft"; key: string | null; draft: string }
  | { type: "spoilers"; key: string | null; allowed: boolean }
  | { type: "viewing"; key: string | null; visible: boolean }
  | { type: "retryLoad"; key: string | null }
  | { type: "attach"; key: string | null; passage: ReaderPassage }
  /** The reader clears the draft once it accepts the question. */
  | { type: "send"; key: string | null; question: string; retryId?: string }
  | { type: "reveal"; passage: ReaderPassage }
  | { type: "mark"; passage: ReaderPassage; shown: boolean }
  | { type: "toggleMark"; passage: ReaderPassage }
  | { type: "bringBack" };
