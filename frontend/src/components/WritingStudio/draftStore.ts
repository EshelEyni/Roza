import { Book } from "../../../../shared/types/books";
import { diffBook } from "./bookChanges";

export type SaveState = "saved" | "pending" | "saving" | "error";
/**
 * What a save confirms. The server no longer sends the whole book back.
 * `previousUpdatedAt` is the server version the changes were applied on.
 */
export type SaveResult = Pick<Book, "id" | "updatedAt" | "wordGoal"> & { previousUpdatedAt?: string };
export const maxWordGoal = 10_000_000;
/** Wait this long after the last edit before saving. */
export const SAVE_DELAY_MS = 800;

/** Old browser drafts used this key prefix. The studio no longer keeps a local copy. */
const legacyDraftPrefix = "roza:writing-draft:";

/** Deletes the browser drafts that older versions of the studio kept. */
export function clearLegacyDrafts(storage: Pick<Storage, "key" | "length" | "removeItem">) {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith(legacyDraftPrefix)) keys.push(key);
    }
    keys.forEach(key => storage.removeItem(key));
  } catch {
    // Storage is blocked. There is nothing to clean up then.
  }
}

function isWordGoal(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= maxWordGoal;
}

const sameTime = (a: unknown, b: unknown) => new Date(String(a)).getTime() === new Date(String(b)).getTime();

// One writer per mounted manuscript. Edits save straight to the server after a
// short pause. Requests are serialized; newer edits are never replaced by a
// response to an older snapshot.
export class DraftStore {
  book: Book;
  state: SaveState = "saved";
  /** When the last save finished in this session, or null before the first one. */
  savedAt: number | null = null;
  error = "";
  /**
   * True when a save landed on a server version this store has not seen, such as a
   * Staging Room approval. The studio sync then takes in that version.
   */
  behind = false;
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
  private readonly legacyGoalKey: string;
  private legacyGoalRaw: string | null = null;

  constructor(
    book: Book,
    private save: (book: Book, confirmed: Book) => Promise<SaveResult>,
    /** Only for the legacy word goal setting. The book itself is never stored locally. */
    private storage: Pick<Storage, "getItem" | "removeItem">,
  ) {
    this.book = structuredClone(book);
    this.confirmed = structuredClone(book);
    this.base = String(book.updatedAt);
    this.legacyGoalKey = `roza:studio:${book.userId}:${book.id}:goal`;
    if (book.wordGoal === undefined) {
      try {
        const raw = storage.getItem(this.legacyGoalKey);
        if (isWordGoal(Number(raw))) this.legacyGoalRaw = raw;
      } catch {
        // The server value and default are still available without local storage.
      }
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
    if (this.book.wordGoal === undefined && this.legacyGoalRaw !== null)
      this.setWordGoal(Number(this.legacyGoalRaw));
  };
  edit = (change: (book: Book) => Book) => {
    this.book = change(this.book);
    this.revision++;
    // Errors require explicit retry, rather than a loop of failing requests.
    if (this.state !== "error") {
      this.state = "pending";
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        void this.flush();
      }, SAVE_DELAY_MS);
    }
    this.emit();
  };
  /** The server version this store last took in. The sync compares it with the server. */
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
   * edits replayed on it. Any edits that remain are saved on top of it.
   */
  adopt = (server: Book, book: Book) => {
    this.held = false;
    this.behind = false;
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
      this.emit();
    }
  };
  flush = (): Promise<void> => {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (!this.dirty || this.held) return Promise.resolve();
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
        this.book = { ...this.book, updatedAt: saved.updatedAt };
        // The latest save wins. If it landed on a version this store has not seen,
        // keep the old base, so the sync takes in what changed elsewhere.
        if (saved.previousUpdatedAt && !sameTime(saved.previousUpdatedAt, this.base)) this.behind = true;
        if (!this.behind) this.base = String(saved.updatedAt);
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
      } catch (error) {
        this.state = "error";
        this.error =
          error instanceof Error && error.message
            ? error.message
            : "Unable to reach the server. Your edits have not been saved online.";
        this.emit();
        return;
      }
    }
    this.state = "saved";
    this.savedAt = Date.now();
    this.emit();
  }
  /** Sends any waiting edits now, then stops notifying listeners. */
  dispose() {
    clearTimeout(this.timer);
    if (this.dirty && this.state !== "error" && !this.held) void this.flush();
    this.listeners.clear();
  }
}
