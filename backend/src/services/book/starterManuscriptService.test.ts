import { Types } from "mongoose";
import { connectToTestDB, disconnectFromTestDB } from "../test/testDBService";
import { BookModel } from "../../models/books/bookModel";
import { StarterManuscriptModel } from "../../models/books/starterManuscriptModel";
import { addStarterManuscripts, copyStarterBook } from "./starterManuscriptService";

function starterBook() {
  const bookId = new Types.ObjectId();
  const chapterId = new Types.ObjectId();
  const characterId = new Types.ObjectId();
  return {
    bookId, chapterId, characterId,
    book: {
      _id: bookId,
      name: "The Happy Hour",
      isArchived: false,
      chapters: [{
        _id: chapterId, bookId, name: "Calendar Invite", isArchived: false,
        text: [{ type: "paragraph", children: [{ text: "Attendance optional (required)." }] }],
        planning: { characters: [{ entityId: String(characterId), note: "" }], themes: [], plotlines: [] },
        drafts: [{ id: "draft-1", chapterId: String(chapterId), name: "Rough draft", text: [], createdAt: "x", updatedAt: "x" }],
      }],
      characters: [{ _id: characterId, bookId, name: "Omer Katz", isArchived: false }],
      themes: [], plotlines: [], notes: [],
      taskBoard: { lists: [{ id: "list", title: "To do", cards: [{ id: "card", title: "Fix the ending", chapterId: String(chapterId) }] }] },
    },
  };
}

describe("copyStarterBook", () => {
  it("gives the copy fresh IDs and keeps every link pointing inside the copy", () => {
    const { book, bookId, chapterId, characterId } = starterBook();
    const userId = new Types.ObjectId();
    const copy = copyStarterBook(book, userId) as typeof book & { userId: Types.ObjectId };
    const chapter = copy.chapters[0];
    const newChapterId = String(chapter._id);

    expect(String(copy.userId)).toBe(String(userId));
    expect(String(copy._id)).not.toBe(String(bookId));
    expect(newChapterId).not.toBe(String(chapterId));
    expect(String(copy.characters[0]._id)).not.toBe(String(characterId));
    expect(String(chapter.bookId)).toBe(String(copy._id));
    expect(chapter.planning.characters[0].entityId).toBe(String(copy.characters[0]._id));
    expect(chapter.drafts[0].chapterId).toBe(newChapterId);
    expect(copy.taskBoard.lists[0].cards[0].chapterId).toBe(newChapterId);
    // The starter itself is never changed.
    expect(String(book.chapters[0]._id)).toBe(String(chapterId));
  });
});

describe("addStarterManuscripts", () => {
  const users = [new Types.ObjectId(), new Types.ObjectId()];

  beforeAll(async () => {
    await connectToTestDB();
    await StarterManuscriptModel.collection.deleteMany({});
    await StarterManuscriptModel.collection.insertOne({ key: "the-happy-hour", order: 0, book: starterBook().book });
  });

  afterAll(async () => {
    await StarterManuscriptModel.collection.deleteMany({});
    await BookModel.collection.deleteMany({ userId: { $in: users } });
    await disconnectFromTestDB();
  });

  it("gives each user an independent copy they can open in the Studio", async () => {
    for (const userId of users) expect(await addStarterManuscripts(userId)).toBe(1);
    const [a, b] = await Promise.all(users.map(userId => BookModel.findOne({ userId }).lean()));
    expect(a?.name).toBe("The Happy Hour");
    expect(a?.chapters).toHaveLength(1);
    expect(String(a?._id)).not.toBe(String(b?._id));
    expect(String(a?.chapters[0]._id)).not.toBe(String(b?.chapters[0]._id));
  });
});
