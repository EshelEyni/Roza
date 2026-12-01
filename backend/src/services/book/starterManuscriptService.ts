import { Types } from "mongoose";
import { BookModel } from "../../models/books/bookModel";
import { StarterManuscriptModel } from "../../models/books/starterManuscriptModel";

const collections = ["chapters", "characters", "themes", "plotlines", "notes"] as const;

function isObjectId(value: unknown): value is Types.ObjectId {
  return !!value && typeof value === "object" && (value as { _bsontype?: string })._bsontype === "ObjectId";
}

/**
 * Replaces every mapped ID inside a raw book. Books link items by ObjectId (bookId)
 * and by ID strings (chapter planning links, draft and task card chapter IDs).
 */
function remap(value: unknown, ids: Map<string, Types.ObjectId>): unknown {
  if (isObjectId(value)) return ids.get(String(value)) ?? value;
  if (typeof value === "string") return ids.has(value) ? String(ids.get(value)) : value;
  if (Array.isArray(value)) return value.map(item => remap(item, ids));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item, ids)]));
  return value;
}

/** Makes a user's own copy of a starter book, with fresh IDs so no two users share an item. */
export function copyStarterBook(book: Record<string, unknown>, userId: Types.ObjectId, at = new Date()) {
  const ids = new Map<string, Types.ObjectId>();
  if (book._id) ids.set(String(book._id), new Types.ObjectId());
  for (const name of collections) {
    for (const item of (book[name] as { _id?: unknown }[] | undefined) ?? [])
      if (item._id) ids.set(String(item._id), new Types.ObjectId());
  }
  const copy = remap(book, ids) as Record<string, unknown>;
  copy._id = copy._id ?? new Types.ObjectId();
  copy.userId = userId;
  copy.createdAt = at;
  copy.updatedAt = at;
  for (const name of collections) {
    for (const item of (copy[name] as Record<string, unknown>[] | undefined) ?? []) {
      item.createdAt = at;
      item.updatedAt = at;
    }
  }
  return copy;
}

/** Gives a user their own copy of every starter manuscript. They can edit or delete it freely. */
export async function addStarterManuscripts(userId: string | Types.ObjectId) {
  const starters = await StarterManuscriptModel.collection.find().sort({ order: 1, createdAt: 1 }).toArray();
  if (!starters.length) return 0;
  const owner = new Types.ObjectId(String(userId));
  const now = Date.now();
  // The first starter shows first under "Recently edited".
  const copies = starters.map((starter, index) =>
    copyStarterBook(starter.book as Record<string, unknown>, owner, new Date(now - index * 1000)));
  await BookModel.collection.insertMany(copies);
  return copies.length;
}
