import type {
  Book,
  BookChange,
  BookCollection,
  BookFieldChanges,
  ChapterDraft,
} from "../../../../shared/types/books";

// A save sends only what changed since the last version the server confirmed.
// diffBook() lists those changes; applyBookChanges() replays them on a book,
// the same way the server does. Both are pure, so an offline queue can reuse them.

type Doc = Record<string, unknown>;

export const bookCollections: BookCollection[] = ["chapters", "characters", "themes", "plotlines", "notes"];
const bookFields = ["name", "language", "filterBy", "isReadMode", "wordGoal", "taskBoard"] as const;
// The server sets these itself. Chapter drafts are diffed one by one.
const skippedItemFields = new Set(["id", "_id", "bookId", "type", "drafts"]);
const skippedDraftFields = new Set(["id", "chapterId"]);

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Drops Mongo ids from paragraph nodes. Nothing reads them, and they add ~10% to the text. */
export function withoutNodeIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutNodeIds) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  const copy: Doc = {};
  for (const [key, child] of Object.entries(value)) if (key !== "_id") copy[key] = withoutNodeIds(child);
  return copy as T;
}

function fieldChanges(before: Doc | undefined, after: Doc, skipped: Set<string>) {
  const set: Doc = {};
  const unset: string[] = [];
  for (const key of new Set([...Object.keys(before || {}), ...Object.keys(after)])) {
    if (skipped.has(key)) continue;
    const value = after[key];
    if (value === undefined) {
      if (before?.[key] !== undefined) unset.push(key);
    } else if (!before || !same(before[key], value)) set[key] = withoutNodeIds(value);
  }
  return { set, unset };
}

const changed = ({ set, unset }: { set: Doc; unset: string[] }) =>
  Object.keys(set).length > 0 || unset.length > 0;

function draftChanges(chapterId: string, before: ChapterDraft[] = [], after: ChapterDraft[] = []) {
  const changes: BookChange[] = [];
  const previous = new Map(before.map(draft => [draft.id, draft]));
  for (const draft of after) {
    const fields = fieldChanges(previous.get(draft.id) as Doc | undefined, draft as unknown as Doc, skippedDraftFields);
    if (changed(fields))
      changes.push({ type: "draft", chapterId, id: draft.id, set: fields.set, ...(fields.unset.length && { unset: fields.unset }) });
  }
  const ids = after.map(draft => draft.id);
  if (needsOrder(before.map(draft => draft.id), ids)) changes.push({ type: "draftOrder", chapterId, ids });
  return changes;
}

/** New entries are appended by the server, so only removals and moves need an order change. */
function needsOrder(before: string[], after: string[]) {
  const kept = before.filter(id => after.includes(id));
  const appended = after.filter(id => !before.includes(id));
  return kept.length !== before.length || !same([...kept, ...appended], after);
}

export function diffBook(before: Book, after: Book): BookChange[] {
  const changes: BookChange[] = [];
  const set: BookFieldChanges = {};
  for (const field of bookFields)
    if (after[field] !== undefined && !same(before[field], after[field]))
      (set as Doc)[field] = after[field];
  if (Object.keys(set).length) changes.push({ type: "book", set });

  for (const collection of bookCollections) {
    const previousItems = (before[collection] || []) as unknown as Doc[];
    const items = (after[collection] || []) as unknown as Doc[];
    const previous = new Map(previousItems.map(item => [String(item.id), item]));
    for (const item of items) {
      const id = String(item.id);
      const old = previous.get(id);
      const fields = fieldChanges(old, item, old ? skippedItemFields : new Set(["id", "_id", "bookId", "type"]));
      if (changed(fields))
        changes.push({ type: "item", collection, id, set: fields.set, ...(fields.unset.length && { unset: fields.unset }) });
      if (old && collection === "chapters")
        changes.push(...draftChanges(id, old.drafts as ChapterDraft[] | undefined, item.drafts as ChapterDraft[] | undefined));
    }
    const ids = items.map(item => String(item.id));
    if (needsOrder(previousItems.map(item => String(item.id)), ids))
      changes.push({ type: "order", collection, ids });
  }
  return changes;
}

const merge = (base: Doc, set: Doc, unset: string[] = []) => {
  const next = { ...base, ...set };
  for (const key of unset) delete next[key];
  return next;
};

/** Replays changes on a book, like the server. Used by tests and offline replay. */
export function applyBookChanges(book: Book, changes: BookChange[]): Book {
  const next = { ...book } as unknown as Doc;
  for (const change of changes) {
    if (change.type === "book") Object.assign(next, change.set);
    else if (change.type === "item") {
      const items = (next[change.collection] || []) as Doc[];
      next[change.collection] = items.some(item => item.id === change.id)
        ? items.map(item => (item.id === change.id ? merge(item, change.set, change.unset) : item))
        : [...items, { ...change.set, id: change.id, bookId: book.id, type: change.collection }];
    } else if (change.type === "order") {
      const items = (next[change.collection] || []) as Doc[];
      next[change.collection] = [
        ...change.ids.map(id => items.find(item => item.id === id)).filter(Boolean),
        ...items.filter(item => item.isArchived && !change.ids.includes(String(item.id))),
      ];
    } else {
      next.chapters = (next.chapters as Doc[]).map(chapter => {
        if (chapter.id !== change.chapterId) return chapter;
        const drafts = (chapter.drafts || []) as Doc[];
        if (change.type === "draftOrder")
          return { ...chapter, drafts: change.ids.map(id => drafts.find(draft => draft.id === id)).filter(Boolean) };
        const draft = drafts.find(entry => entry.id === change.id);
        return {
          ...chapter,
          drafts: draft
            ? drafts.map(entry => (entry === draft ? merge(entry, change.set as Doc, change.unset) : entry))
            : [...drafts, { ...change.set, id: change.id, chapterId: change.chapterId }],
        };
      });
    }
  }
  return next as unknown as Book;
}

/* ---------- taking in changes made elsewhere ---------- */

// The book can change on the server while Writing Studio is open. The author approves
// changes in the Staging Room, or edits the book in another tab. rebaseBook() moves the
// author's unsaved edits onto that newer version, like a rebase in git.

/** One field that both the unsaved edits and the newer server version changed. */
export type BookConflict = {
  /** "book" for book-level fields such as the task board. */
  collection: BookCollection | "book";
  /** The item id, or the chapter id for a draft field. Empty for book fields. */
  id: string;
  /** Set for a draft field. */
  draftId?: string;
  field: string;
};

/** Which side wins a field that both sides changed. */
export type ConflictChoice = "mine" | "theirs";

type FieldValue = { conflict: BookConflict; value: unknown };

function fieldValues(changes: BookChange[]): Map<string, FieldValue> {
  const fields = new Map<string, FieldValue>();
  const add = (conflict: BookConflict, value: unknown) =>
    fields.set(fieldKey(conflict), { conflict, value });
  for (const change of changes) {
    if (change.type === "book") {
      for (const [field, value] of Object.entries(change.set)) add({ collection: "book", id: "", field }, value);
    } else if (change.type === "item") {
      const item = { collection: change.collection, id: change.id };
      for (const [field, value] of Object.entries(change.set)) add({ ...item, field }, value);
      for (const field of change.unset || []) add({ ...item, field }, undefined);
    } else if (change.type === "draft") {
      const draft = { collection: "chapters" as const, id: change.chapterId, draftId: change.id };
      for (const [field, value] of Object.entries(change.set)) add({ ...draft, field }, value);
      for (const field of change.unset || []) add({ ...draft, field }, undefined);
    }
  }
  return fields;
}

const fieldKey = (c: Omit<BookConflict, "field"> & { field: string }) =>
  JSON.stringify([c.collection, c.id, c.draftId ?? "", c.field]);

/** The fields that the unsaved edits and the server both changed, to different values. */
export function findConflicts(confirmed: Book, local: Book, server: Book): BookConflict[] {
  const mine = fieldValues(diffBook(confirmed, local));
  const theirs = fieldValues(diffBook(confirmed, server));
  const conflicts: BookConflict[] = [];
  for (const [key, { conflict, value }] of mine) {
    const other = theirs.get(key);
    if (other && !same(other.value, value)) conflicts.push(conflict);
  }
  return conflicts;
}

/** Keeps the local order. Drops what the server removed and appends what it created. */
function rebaseOrder(local: string[], confirmed: string[], server: string[]) {
  const known = new Set(confirmed);
  const kept = local.filter(id => server.includes(id) || !known.has(id));
  return [...kept, ...server.filter(id => !known.has(id) && !kept.includes(id))];
}

const itemsOf = (book: Book, collection: BookCollection) => (book[collection] || []) as unknown as Doc[];
const idsOf = (items: Doc[] | undefined) => (items || []).map(item => String(item.id));
const findItem = (book: Book, collection: BookCollection, id: string) =>
  itemsOf(book, collection).find(item => item.id === id);

/** Keeps only the fields that `keep` accepts. Returns null when nothing is left. */
function onlyFields<T extends { set: object; unset?: string[] }>(change: T, keep: (field: string) => boolean): T | null {
  const set = Object.fromEntries(Object.entries(change.set).filter(([field]) => keep(field)));
  const unset = (change.unset || []).filter(keep);
  if (!Object.keys(set).length && !unset.length) return null;
  const next = { ...change, set };
  if (unset.length) next.unset = unset;
  else delete next.unset;
  return next;
}

/**
 * Applies the unsaved edits (confirmed → local) on top of the server version.
 * A field that only one side changed takes that side's value. For a field both sides
 * changed, `choice` picks the winner. Chapter text that loses is not thrown away:
 * it becomes a new draft of its chapter, named by `draftName`.
 */
export function rebaseBook(
  confirmed: Book,
  local: Book,
  server: Book,
  choice: ConflictChoice,
  draftName: (side: ConflictChoice) => string = side => (side === "mine" ? "Unsaved edits" : "Approved version"),
): Book {
  const conflicts = new Set(findConflicts(confirmed, local, server).map(fieldKey));
  const wins = (c: Omit<BookConflict, "field">) => (field: string) =>
    choice === "mine" || !conflicts.has(fieldKey({ ...c, field }));
  const changes: BookChange[] = [];
  for (const change of diffBook(confirmed, local)) {
    let next: BookChange | null = change;
    if (change.type === "book") {
      next = onlyFields(change, wins({ collection: "book", id: "" }));
    } else if (change.type === "item") {
      // The server removed the item. A partial edit would recreate it broken.
      const removed = findItem(confirmed, change.collection, change.id) && !findItem(server, change.collection, change.id);
      next = removed ? null : onlyFields(change, wins({ collection: change.collection, id: change.id }));
    } else if (change.type === "order") {
      const ids = rebaseOrder(change.ids, idsOf(itemsOf(confirmed, change.collection)), idsOf(itemsOf(server, change.collection)));
      next = { ...change, ids };
    } else if (!findItem(server, "chapters", change.chapterId)) {
      next = null;
    } else if (change.type === "draft") {
      next = onlyFields(change, wins({ collection: "chapters", id: change.chapterId, draftId: change.id }));
    } else {
      const drafts = (book: Book) => idsOf(findItem(book, "chapters", change.chapterId)?.drafts as Doc[] | undefined);
      next = { ...change, ids: rebaseOrder(change.ids, drafts(confirmed), drafts(server)) };
    }
    if (next) changes.push(next);
  }

  let book = applyBookChanges(server, changes);
  // Keep the chapter text that lost as a draft. Nothing the author wrote or approved is gone.
  const loser: ConflictChoice = choice === "mine" ? "theirs" : "mine";
  const lostBook = loser === "mine" ? local : server;
  for (const chapter of book.chapters) {
    if (!conflicts.has(fieldKey({ collection: "chapters", id: chapter.id, field: "text" }))) continue;
    const source = findItem(lostBook, "chapters", chapter.id);
    if (!source) continue;
    const now = new Date().toISOString();
    const draft = {
      id: crypto.randomUUID(),
      chapterId: chapter.id,
      name: draftName(loser),
      text: structuredClone(source.text),
      annotations: structuredClone(source.annotations || []),
      format: source.format || "prose",
      createdAt: now,
      updatedAt: now,
    } as ChapterDraft;
    book = {
      ...book,
      chapters: book.chapters.map(c => (c.id === chapter.id ? { ...c, drafts: [...(c.drafts || []), draft] } : c)),
    };
  }
  return { ...book, updatedAt: server.updatedAt };
}
