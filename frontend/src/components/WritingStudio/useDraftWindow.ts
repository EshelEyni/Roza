import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, Chapter } from "../../../../shared/types/books";
import { isMainBackup, matchingMainDraft } from "./chapterDrafts";
import type { DraftStore } from "./draftStore";
import {
  draftWindowBoundsKey,
  draftWindowChannelName,
  draftWindowUrl,
  type DraftWindowAction,
  type DraftWindowState,
} from "./draftWindowChannel";
import { usePopout, windowFeatures } from "./popoutWindow";

export type DraftTarget = { chapterId: string; draftId: string };

function find(book: Book, target: DraftTarget | null) {
  const chapter = book.chapters.find(c => c.id === target?.chapterId && !c.isArchived);
  return { chapter, draft: chapter?.drafts?.find(d => d.id === target?.draftId) };
}

/**
 * The main window's side of the draft window. One draft at a time can be in its own
 * window. The main window applies and saves every edit made there.
 */
export function useDraftWindow({
  store,
  language,
  dark,
  fontSize,
  onAction,
  onClosed,
}: {
  store: DraftStore;
  language: "en" | "he";
  dark: boolean;
  fontSize: string;
  onAction: (action: DraftWindowAction, target: DraftTarget) => void;
  /** The author closed the draft window. */
  onClosed: (target: DraftTarget) => void;
}) {
  const book = store.book;
  const [target, setTarget] = useState<DraftTarget | null>(null);
  const [revision, setRevision] = useState(0);
  const { chapter, draft } = find(book, target);
  const version = draft ? `${draft.id}:${revision}` : "";
  // The draft as it was when this version began. Later edits come from the window itself.
  const seed = useRef({ version, draft });
  if (seed.current.version !== version) seed.current = { version, draft };
  const seeded = seed.current.draft;

  // The window needs the names of the other drafts, not their text.
  const others = JSON.stringify(
    chapter?.drafts?.map(({ id, chapterId, name, kind, createdAt }) =>
      ({ id, chapterId, name, kind, createdAt, updatedAt: createdAt, text: [] })) ?? [],
  );
  const main = useMemo<Chapter | undefined>(
    () => chapter && {
      ...chapter, description: [], planning: undefined, taskBoard: undefined, annotations: undefined,
      drafts: JSON.parse(others),
    },
    // Only what the window shows: a draft edit must not send Main again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chapter?.id, chapter?.name, chapter?.text, chapter?.format, chapter?.mainSourceDraftId, others],
  );
  const matchingMain = useMemo(
    () => !!chapter && !!draft && !chapter.mainSourceDraftId && !!chapter.drafts?.some(isMainBackup) &&
      matchingMainDraft(chapter, chapter.drafts.filter(d => !isMainBackup(d)))?.id === draft.id,
    [chapter, draft],
  );
  const { state: saveState, savedAt } = store;
  const state = useMemo<DraftWindowState | null>(
    () => main && seeded
      ? { version, draft: seeded, chapter: main, matchingMain, bookId: book.id, bookName: book.name,
          language, dark, fontSize, saveState, savedAt }
      : null,
    [version, seeded, main, matchingMain, book.id, book.name, language, dark, fontSize, saveState, savedAt],
  );

  const { popped, blocked, popOut, close: closeWindow, dismissBlocked } = usePopout<DraftWindowState, DraftWindowAction>({
    channelName: draftWindowChannelName(book.id),
    windowName: `roza-draft-${book.id}`,
    url: owner => draftWindowUrl(book.id, owner),
    features: () => windowFeatures(draftWindowBoundsKey, { width: 760, height: 900 }),
    state,
    onAction: action => {
      if (!target || !action) return;
      // Typed before the window loaded the newer version: that version stays.
      if (action.type === "change" && action.version !== version) return;
      onAction(action, target);
    },
    // After a reload the window needs the text as it is now.
    onReady: () => setRevision(n => n + 1),
    onClosed: () => {
      setTarget(null);
      if (target) onClosed(target);
    },
  });

  function close() {
    closeWindow();
    setTarget(null);
  }

  // The draft or its chapter was deleted, here or elsewhere.
  const lost = !!target && !draft;
  useEffect(() => {
    if (!lost) return;
    closeWindow();
    setTarget(null);
  }, [lost, closeWindow]);

  return {
    /** The draft that is in its own window now. */
    target: popped ? target : null,
    draft: popped ? draft : undefined,
    blocked,
    dismissBlocked,
    /** Opens a draft in the window. An open window switches to it. */
    open(next: DraftTarget) {
      if (!popOut()) return false;
      setTarget(next);
      return true;
    },
    /** The open window shows another draft. */
    show: setTarget,
    focus: popOut,
    close,
    /** A newer server version was taken in: the window loads its draft again if it changed. */
    refresh(before: Book) {
      if (JSON.stringify(find(before, target).draft) !== JSON.stringify(find(store.book, target).draft))
        setRevision(n => n + 1);
    },
  };
}
