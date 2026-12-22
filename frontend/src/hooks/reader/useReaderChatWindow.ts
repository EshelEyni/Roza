import { useCallback, useMemo, useRef, useState } from "react";
import type { ReaderPassage } from "../../../../shared/types/readerChat";
import type { PassageMarks } from "../../components/Reader/ReaderPassageMarks";
import { usePopout, windowFeatures } from "../../components/WritingStudio/popoutWindow";
import { readerPassageKey } from "../../services/readerChatPresentation";
import {
  chatWindowBoundsKey,
  chatWindowChannelName,
  chatWindowCommands,
  chatWindowUrl,
  type ReaderChatWindowAction,
  type ReaderChatWindowState,
} from "../../services/readerChatWindow";
import type { ReaderChatController } from "../useReaderChat";

/**
 * The reader's side of the AI window. The reader keeps the conversations, sends the
 * questions and saves the drafts. The window shows them and sends back what the user does.
 */
export function useReaderChatWindow({ bookId, bookTitle, theme, chat, marks, onReveal, onBringBack }: {
  bookId: string;
  bookTitle: string;
  theme: ReaderChatWindowState["theme"];
  chat: ReaderChatController;
  marks: PassageMarks;
  onReveal: (passage: ReaderPassage) => void;
  onBringBack: () => void;
}) {
  // The quotes visible in the window. Each one marks its passage in the book, as in the panel.
  const shown = useRef<Array<{ key: string; unregister: () => void }>>([]);
  const [passages, setPassages] = useState<ReaderPassage[]>([]);
  const viewed = useRef(new Set<string | null>());

  /** The window is gone or reloaded, so nothing in it is visible now. */
  function reset() {
    shown.current.forEach(mark => mark.unregister());
    shown.current = [];
    setPassages([]);
    viewed.current.forEach(key => { if (key) chat.forTab(key).setViewing(false); });
    viewed.current.clear();
  }

  function mark(passage: ReaderPassage, visible: boolean) {
    const key = readerPassageKey(passage);
    if (visible) {
      shown.current.push({ key, unregister: marks.register(passage) });
      setPassages(current => current.some(p => readerPassageKey(p) === key) ? current : [...current, passage]);
      return;
    }
    const index = shown.current.findIndex(entry => entry.key === key);
    if (index >= 0) shown.current.splice(index, 1)[0].unregister();
    if (!shown.current.some(entry => entry.key === key))
      setPassages(current => current.filter(p => readerPassageKey(p) !== key));
  }

  function run(action: ReaderChatWindowAction) {
    if (action.type === "command") {
      if (chatWindowCommands.includes(action.name))
        (chat[action.name] as (...args: unknown[]) => unknown)(...action.args);
    } else if (action.type === "reveal") onReveal(action.passage);
    else if (action.type === "mark") mark(action.passage, action.shown);
    else if (action.type === "toggleMark") marks.toggle(action.passage);
    else if (action.type === "bringBack") {
      reset();
      close();
      onBringBack();
    } else if (action.key) {
      const tab = chat.forTab(action.key);
      if (action.type === "draft") tab.setDraft(action.draft);
      else if (action.type === "spoilers") tab.setSpoilersAllowed(action.allowed);
      else if (action.type === "retryLoad") tab.retryLoad();
      else if (action.type === "attach") tab.attach(action.passage);
      else if (action.type === "viewing") {
        if (action.visible) viewed.current.add(action.key);
        else viewed.current.delete(action.key);
        tab.setViewing(action.visible);
      } else if (action.type === "send" && tab.send(action.question, action.retryId) && !action.retryId)
        tab.setDraft("");
    }
  }

  const { workspace } = chat;
  const state = useMemo<ReaderChatWindowState>(() => ({
    workspace, bookTitle, theme,
    hiddenMarks: passages.filter(passage => !marks.enabled(passage)).map(readerPassageKey),
  }), [workspace, bookTitle, theme, passages, marks]);

  const open = useRef(false);
  const { popped, popOut, close } = usePopout<ReaderChatWindowState, ReaderChatWindowAction>({
    channelName: chatWindowChannelName(bookId),
    windowName: `roza-ai-${bookId}`,
    url: owner => chatWindowUrl(bookId, owner),
    features: () => windowFeatures(chatWindowBoundsKey, { width: 620, height: 900 }),
    state,
    // A closing window can still report that it is hidden. The panel may be beside the book by then.
    onAction: action => { if (open.current && action) run(action); },
    onReady: reset,
    onClosed: reset,
  });
  open.current = popped;

  const latestPopOut = useRef(popOut);
  latestPopOut.current = popOut;
  return {
    /** The conversations are in their own window now. */
    popped,
    /** Opens the window, or brings the open one to the front. False when the browser blocked it. */
    popOut: useCallback(() => latestPopOut.current(), []),
  };
}
