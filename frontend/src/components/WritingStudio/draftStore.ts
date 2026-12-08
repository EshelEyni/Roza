import { Book } from "../../../../shared/types/books";
import { diffBook } from "./bookChanges";

export type SaveState = "saved" | "pending" | "saving" | "error";
export type Recovery = { book: Book; base: string };
/** What a save confirms. The server no longer sends the whole book back. */
export type SaveResult = Pick<Book, "id" | "updatedAt" | "wordGoal">;
export const maxWordGoal = 10_000_000;

function isWordGoal(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= maxWordGoal;
}

// One writer per mounted manuscript. Requests are serialized; newer local edits
// are never replaced by a response to an older snapshot.
export class DraftStore {
  book: Book;
  state: SaveState = "saved";
  /** When the last save finished in this session, or null before the first one. */
  savedAt: number | null = null;
  error = "";
  storageError = false;
  recovery: Recovery | null = null;
  private readonly owner = crypto.randomUUID();
  private recoveryRaw: string | null = null;
  private revision = 0;
  private savedRevision = 0;
  private base: string;
  /** The last version the server confirmed. Saves send only the changes since it. */
  private confirmed: Book;
  private running: Promise<void> | null = null;
  /** True while a newer server version is being taken in. Saves wait. */
  private held = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  readonly key: string;
  private readonly legacyGoalKey: string;
  private legacyGoalRaw: string | null = null;

  constructor(
    book: Book,
    private save: (book: Book, confirmed: Book) => Promise<SaveResult>,
    private storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  ) {
    this.book = structuredClone(book);
    this.confirmed = structuredClone(book);
    this.base = String(book.updatedAt);
    this.key = `roza:writing-draft:${book.userId}:${book.id}`;
    this.legacyGoalKey = `roza:studio:${book.userId}:${book.id}:goal`;
    if (book.wordGoal === undefined) {
      try {
        const raw = storage.getItem(this.legacyGoalKey);
        if (isWordGoal(Number(raw))) this.legacyGoalRaw = raw;
      } catch {
        // The server value and default are still available without local storage.
      }
    }
    try {
      const raw = storage.getItem(this.key);
      if (raw) {
        this.recoveryRaw = raw;
        const draft = JSON.parse(raw) as Recovery;
        if (
          draft.book?.id === book.id &&
          draft.book.userId === book.userId &&
          Array.isArray(draft.book.chapters)
        )
          this.recovery = draft;
        else this.storageError = true;
      }
    } catch {
      this.storageError = true;
    }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private emit() {
    this.listeners.forEach(listener => listener());
  }
  get dirty() {
    return this.revision !== this.savedRevision;
  }
  get wordGoal() {
    return this.book.wordGoal ?? (this.legacyGoalRaw === null ? 50_000 : Number(this.legacyGoalRaw));
  }
  setWordGoal = (wordGoal: number) => {
    if (isWordGoal(wordGoal) && this.book.wordGoal !== wordGoal)
      this.edit(book => ({ ...book, wordGoal }));
  };
  migrateWordGoal = () => {
    if (!this.recovery && this.book.wordGoal === undefined && this.legacyGoalRaw !== null)
      this.setWordGoal(Number(this.legacyGoalRaw));
  };
  private persist() {
    try {
      this.storage.setItem(
        this.key,
        JSON.stringify({
          book: this.book,
          base: this.base,
          owner: this.owner,
          revision: this.revision,
        }),
      );
      this.storageError = false;
    } catch {
      this.storageError = true;
    }
  }
  edit = (change: (book: Book) => Book) => {
    if (this.recovery) return;
    this.book = change(this.book);
    this.revision++;
    this.persist();
    // Errors require explicit retry, rather than a loop of failing requests.
    if (this.state !== "error") {
      this.state = "pending";
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        void this.flush();
      }, 1500);
    }
    this.emit();
  };
  restore = () => {
    if (!this.recovery || this.recovery.base !== this.base) return;
    const draft = this.recovery.book;
    this.recovery = null;
    this.edit(book => ({ ...draft, wordGoal: draft.wordGoal ?? book.wordGoal }));
  };
  discardRecovery = () => {
    try {
      if (this.storage.getItem(this.key) === this.recoveryRaw)
        this.storage.removeItem(this.key);
    } catch {
      this.storageError = true;
    }
    this.recovery = null;
    this.emit();
  };
  canRestore() {
    return this.recovery?.base === this.base;
  }
  /** The server version the next save is based on. */
  get version() {
    return this.base;
  }
  /** The last version the server confirmed, without the unsaved edits. */
  get confirmedBook(): Book {
    return this.confirmed;
  }
  /**
   * Stops saving while a newer server version is taken in. It waits for a save
   * that is already running. Call adopt() or resume() after it.
   */
  hold = async () => {
    this.held = true;
    clearTimeout(this.timer);
    await this.running?.catch(() => undefined);
  };
  resume = () => {
    this.held = false;
    if (this.dirty && this.state !== "error") void this.flush();
  };
  /**
   * Takes in a newer server version. `book` is that version with the unsaved
   * edits replayed on it. Any edits that remain are saved against the new version.
   */
  adopt = (server: Book, book: Book) => {
    this.held = false;
    this.confirmed = structuredClone(server);
    this.base = String(server.updatedAt);
    this.book = book;
    if (this.state === "error") {
      this.state = "saved";
      this.error = "";
    }
    if (diffBook(this.confirmed, this.book).length) {
      this.edit(current => current);
    } else {
      this.savedRevision = this.revision;
      this.state = "saved";
      try {
        const raw = this.storage.getItem(this.key);
        if (raw && JSON.parse(raw)?.owner === this.owner) this.storage.removeItem(this.key);
      } catch {
        this.storageError = true;
      }
      this.emit();
    }
  };
  flush = (): Promise<void> => {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (!this.dirty || this.recovery || this.held) return Promise.resolve();
    this.running = this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  };
  private async drain() {
    while (this.dirty) {
      const revision = this.revision;
      const snapshot = structuredClone({ ...this.book, updatedAt: this.base });
      this.state = "saving";
      this.error = "";
      this.emit();
      try {
        const saved = await this.save(snapshot, this.confirmed);
        if (!saved?.id || !saved.updatedAt)
          throw new Error("The server did not confirm the save.");
        this.confirmed = { ...snapshot, updatedAt: saved.updatedAt };
        this.base = String(saved.updatedAt);
        this.book = { ...this.book, updatedAt: saved.updatedAt };
        if (snapshot.wordGoal !== undefined && saved.wordGoal !== snapshot.wordGoal)
          throw new Error("The server did not confirm the manuscript word goal.");
        if (saved.wordGoal !== undefined && this.legacyGoalRaw !== null) {
          try {
            if (this.storage.getItem(this.legacyGoalKey) === this.legacyGoalRaw)
              this.storage.removeItem(this.legacyGoalKey);
            this.legacyGoalRaw = null;
          } catch {
            // The saved value now takes precedence even if cleanup is unavailable.
          }
        }
        this.savedRevision = revision;
        if (this.dirty) this.persist();
        else {
          try {
            const raw = this.storage.getItem(this.key);
            const current = raw ? JSON.parse(raw) : null;
            if (current?.owner === this.owner && current.revision === revision)
              this.storage.removeItem(this.key);
          } catch {
            this.storageError = true;
          }
        }
      } catch (error) {
        this.state = "error";
        this.error =
          error instanceof Error && error.message
            ? error.message
            : "Unable to reach the server. Your edits have not been saved online.";
        this.persist();
        this.emit();
        return;
      }
    }
    this.state = "saved";
    this.savedAt = Date.now();
    this.emit();
  }
  dispose() {
    clearTimeout(this.timer);
    if (this.dirty) this.persist();
    this.listeners.clear();
  }
}
