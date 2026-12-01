import { Types } from "mongoose";
import { ReaderBookModel } from "../../models/reader/readerBookModel";
import { ReaderStarterBookModel } from "../../models/reader/readerStarterBookModel";
import { defaultReaderPreferences } from "./readerUtilService";

/**
 * Gives a user their own copy of every starter book. The EPUB files are shared, not copied,
 * so each user keeps their own progress and can remove the book without affecting anyone else.
 */
export async function addStarterBooks(userId: string | Types.ObjectId) {
  const starters = await ReaderStarterBookModel.find().sort({ order: 1, createdAt: 1 }).lean();
  if (!starters.length) return 0;
  const owner = new Types.ObjectId(String(userId));
  const now = Date.now();
  const docs = starters.map((book, index) => {
    const doc = new ReaderBookModel({
      userId: owner,
      title: book.title,
      author: book.author,
      cover: book.cover,
      filename: book.filename,
      size: book.size,
      fileId: book.fileId,
      originalFileId: book.originalFileId,
      state: { location: "", progress: 0, savedAt: 0, preferences: defaultReaderPreferences },
    }).toObject({ transform: false, virtuals: false, depopulate: true });
    // Keep the starter order under "Recent activity": the first book is the newest.
    const at = new Date(now - index * 1000);
    return { ...(doc as unknown as Record<string, unknown>), createdAt: at, updatedAt: at };
  });
  await ReaderBookModel.collection.insertMany(docs);
  return docs.length;
}
