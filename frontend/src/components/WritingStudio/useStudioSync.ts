import { useEffect, useRef } from "react";
import type { Book } from "../../../../shared/types/books";
import bookApi from "../../services/bookApiService";
import { onBookUpdate } from "../../services/bookUpdates";
import type { ConfirmationOptions } from "../Modals/ConfirmDialog";
import { findConflicts, rebaseBook, type BookConflict, type ConflictChoice } from "./bookChanges";
import type { DraftStore } from "./draftStore";

/** How often an open, visible Writing Studio asks whether the book changed elsewhere. */
export const SYNC_INTERVAL_MS = 15_000;

const sameTime = (a: unknown, b: unknown) => new Date(String(a)).getTime() === new Date(String(b)).getTime();

type Translate = (text: string, ...values: (string | number)[]) => string;

function conflictNames(book: Book, conflicts: BookConflict[], t: Translate) {
  const names = new Set<string>();
  for (const conflict of conflicts) {
    if (conflict.collection === "book") names.add(conflict.field === "taskBoard" ? t("Task board") : t("Book settings"));
    else {
      const item = book[conflict.collection]?.find(entry => entry.id === conflict.id);
      names.add(`“${item?.name?.trim() || t("Untitled")}”`);
    }
  }
  return [...names];
}

/**
 * Keeps an open Writing Studio in step with the server. When the book changes elsewhere
 * (an approval in the Staging Room, another tab), it loads the new version and replays the
 * author's unsaved edits on it. If both changed the same field, the author chooses which
 * one stays. Chapter text that loses is kept as a draft.
 */
export function useStudioSync({
  store,
  bookId,
  t,
  confirm,
  onUpdated,
}: {
  store: DraftStore;
  bookId: string;
  t: Translate;
  confirm: (options: ConfirmationOptions) => Promise<boolean>;
  /** Called after a newer version was taken in, with the book from before it. */
  onUpdated: (before: Book) => void;
}) {
  const latest = useRef({ t, confirm, onUpdated });
  latest.current = { t, confirm, onUpdated };

  useEffect(() => {
    let checking = false;
    let again = false;
    let stopped = false;
    const controller = new AbortController();

    async function takeIn() {
      if (store.recovery) return;
      const version = await bookApi.getVersion(bookId, controller.signal);
      if (stopped || sameTime(version, store.version)) return;
      await store.hold();
      try {
        // A save that just finished may have caught up with the server.
        if (stopped || sameTime(version, store.version)) return;
        const server = { ...(await bookApi.getLatest(bookId, controller.signal)), publishing: undefined };
        if (stopped || store.recovery || sameTime(server.updatedAt, store.version)) return;
        let choice: ConflictChoice = "mine";
        const { t, confirm } = latest.current;
        const conflicts = findConflicts(store.confirmedBook, store.book, server);
        if (conflicts.length) {
          const names = conflictNames(store.book, conflicts, t).join(", ");
          const useApproved = await confirm({
            title: t("This book changed elsewhere"),
            message: t(
              "Approved changes reached {0}, which you are editing. Use the approved version, or keep your edits? Chapter text you don't keep is saved as a draft.",
              names,
            ),
            confirmLabel: t("Use approved version"),
            cancelLabel: t("Keep my edits"),
          });
          if (stopped) return;
          choice = useApproved ? "theirs" : "mine";
        }
        const before = store.book;
        // Edits typed while the dialog was open are part of store.book, so they are kept too.
        const merged = rebaseBook(store.confirmedBook, store.book, server, choice, side =>
          side === "mine" ? t("Your unsaved edits") : t("Approved version"),
        );
        store.adopt(server, merged);
        latest.current.onUpdated(before);
      } finally {
        if (!stopped) store.resume();
      }
    }

    async function check() {
      if (stopped) return;
      if (checking) {
        again = true;
        return;
      }
      checking = true;
      try {
        do {
          again = false;
          await takeIn().catch(() => {
            // Offline or the server is busy. The next check tries again.
          });
        } while (again && !stopped);
      } finally {
        checking = false;
      }
    }

    const visible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const stopListening = onBookUpdate(id => {
      if (!id || id === bookId) void check();
    });
    // A save that the server refused because the book changed: take in the new version now.
    let staleSave = false;
    const stopWatchingSaves = store.subscribe(() => {
      const stale = store.state === "error" && store.error.includes("changed in another session");
      if (stale && !staleSave) void check();
      staleSave = stale;
    });
    const timer = window.setInterval(visible, SYNC_INTERVAL_MS);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", visible);
    // The cached copy that opened the Studio may be older than the server.
    void check();
    return () => {
      stopped = true;
      controller.abort();
      stopListening();
      stopWatchingSaves();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", visible);
    };
  }, [store, bookId]);
}
