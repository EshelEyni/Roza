import mongoose, { Types } from "mongoose";
import { connectToTestDB, disconnectFromTestDB } from "../test/testDBService";
import { ReaderBookModel } from "../../models/reader/readerBookModel";
import { ReaderStarterBookModel } from "../../models/reader/readerStarterBookModel";
import { addStarterBooks } from "./readerStarterLibraryService";
import { permanentlyDeleteReaderBook } from "./readerBookManagementService";
import { readerUploadLimit, uploadedBookCount } from "./readerUploadLimitService";

describe("starter library", () => {
  const fileId = new Types.ObjectId();
  const userA = new Types.ObjectId();
  const userB = new Types.ObjectId();
  const files = () => mongoose.connection.collection("reader_files.files");

  beforeAll(async () => {
    await connectToTestDB({ isRemoteDB: true });
    await files().insertOne({ _id: fileId, filename: "alice.epub", metadata: { starter: true } });
    await ReaderStarterBookModel.create([
      { title: "Alice", author: "Lewis Carroll", filename: "alice.epub", size: 10, fileId, originalFileId: fileId, order: 0 },
      { title: "Holmes", filename: "holmes.epub", size: 10, fileId: new Types.ObjectId(), originalFileId: new Types.ObjectId(), order: 1 },
    ]);
  });

  afterAll(async () => {
    await ReaderStarterBookModel.deleteMany({});
    await ReaderBookModel.deleteMany({ userId: { $in: [userA, userB] } });
    await files().deleteOne({ _id: fileId });
    await disconnectFromTestDB();
  });

  it("gives each user their own books that point at the one shared file", async () => {
    expect(await addStarterBooks(userA)).toBe(2);
    expect(await addStarterBooks(userB)).toBe(2);
    const books = await ReaderBookModel.find({ userId: userA }).sort({ updatedAt: -1 }).select("+fileId").lean();
    expect(books.map(book => book.title)).toEqual(["Alice", "Holmes"]);
    expect(books[0].archived).toBe(false);
    expect(String(books[0].fileId)).toBe(String(fileId));
    expect(await files().countDocuments({ _id: fileId })).toBe(1);
  });

  it("lets a user remove a starter book without deleting the shared file", async () => {
    for (const userId of [userA, userB]) {
      const book = await ReaderBookModel.findOneAndUpdate({ userId, title: "Alice" }, { archived: true }, { new: true });
      await permanentlyDeleteReaderBook(String(book!._id), String(userId));
    }
    expect(await ReaderBookModel.countDocuments({ title: "Alice", userId: { $in: [userA, userB] } })).toBe(0);
    expect(await files().countDocuments({ _id: fileId })).toBe(1);
  });

  it("does not count starter books as uploads", async () => {
    expect(await uploadedBookCount(userB)).toBe(0);
  });
});

describe("upload limits", () => {
  it("allows 6 for users, 2 for demo guests and no limit for admins", () => {
    expect(readerUploadLimit(["user"])).toBe(6);
    expect(readerUploadLimit(["demo"])).toBe(2);
    expect(readerUploadLimit(["user", "admin"])).toBeNull();
  });
});
