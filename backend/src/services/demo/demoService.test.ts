import mongoose, { Types } from "mongoose";
import express from "express";
import request from "supertest";
import { asyncLocalStorage } from "../ALSService";
import { errorHandler } from "../error/errorService";
import { connectToTestDB, disconnectFromTestDB } from "../test/testDBService";
import { createTestUser, deleteTestUser } from "../test/testUtilService";
import { UserModel } from "../../models/user/userModel";
import { BookModel } from "../../models/books/bookModel";
import { ReaderBookModel } from "../../models/reader/readerBookModel";
import { ReaderAnnotationModel } from "../../models/reader/readerAnnotationModel";
import { createDemoUser, purgeExpiredDemoUsers, remapIds } from "./demoService";
import { limitReaderUploads } from "../reader/readerUploadLimitService";
import { DemoVisitModel } from "../../models/demo/demoVisitModel";

describe("remapIds", () => {
  it("replaces mapped ObjectIds in nested objects and arrays and keeps the rest", () => {
    const oldId = new Types.ObjectId();
    const newId = new Types.ObjectId();
    const other = new Types.ObjectId();
    const date = new Date(0);
    const result = remapIds(
      { a: oldId, list: [oldId, other], nested: { bookId: oldId, at: date } },
      new Map([[String(oldId), newId]]),
    ) as { a: Types.ObjectId; list: Types.ObjectId[]; nested: { bookId: Types.ObjectId; at: Date } };
    expect(String(result.a)).toBe(String(newId));
    expect(result.list.map(String)).toEqual([String(newId), String(other)]);
    expect(String(result.nested.bookId)).toBe(String(newId));
    expect(result.nested.at).toBe(date);
  });
});

describe("demo guests", () => {
  let templateId: Types.ObjectId;
  const fileId = new Types.ObjectId();
  const bookId = new Types.ObjectId();
  const readerBookId = new Types.ObjectId();

  beforeAll(async () => {
    await connectToTestDB();
    const template = await createTestUser();
    templateId = new Types.ObjectId(template.id);
    process.env.DEMO_TEMPLATE_USERNAME = template.username;
    await BookModel.collection.insertOne({
      _id: bookId, userId: templateId, name: "Demo novel",
      chapters: [{ _id: new Types.ObjectId(), bookId, title: "One" }],
    });
    await ReaderBookModel.collection.insertOne({
      _id: readerBookId, userId: templateId, title: "Classic", filename: "c.epub", size: 1,
      fileId, originalFileId: fileId,
    });
    await ReaderAnnotationModel.collection.insertOne({
      userId: templateId, bookId: readerBookId, cfi: "epubcfi(/6/2)", color: "yellow",
    });
  });

  afterAll(async () => {
    for (const model of [BookModel, ReaderBookModel, ReaderAnnotationModel])
      await model.collection.deleteMany({ userId: templateId });
    await deleteTestUser(String(templateId));
    delete process.env.DEMO_TEMPLATE_USERNAME;
    await disconnectFromTestDB();
  });

  it("gives each guest its own copy of the template content", async () => {
    const guest = await createDemoUser();
    const guestId = guest._id as Types.ObjectId;
    expect(guest.roles).toEqual(["demo"]);
    expect(guest.demoExpiresAt!.getTime()).toBeGreaterThan(Date.now());

    const book = await BookModel.collection.findOne({ userId: guestId });
    expect(book?.name).toBe("Demo novel");
    expect(String(book?._id)).not.toBe(String(bookId));
    expect(String(book?.chapters[0].bookId)).toBe(String(book?._id));

    const readerBook = await ReaderBookModel.collection.findOne({ userId: guestId });
    expect(String(readerBook?._id)).not.toBe(String(readerBookId));
    // The EPUB bytes are shared with the template, not copied.
    expect(String(readerBook?.fileId)).toBe(String(fileId));
    const annotation = await ReaderAnnotationModel.collection.findOne({ userId: guestId });
    expect(String(annotation?.bookId)).toBe(String(readerBook?._id));

    expect(await BookModel.collection.countDocuments({ userId: templateId })).toBe(1);
    await UserModel.collection.updateOne({ _id: guestId }, { $set: { demoExpiresAt: new Date(0) } });
  });

  it("lets a guest upload up to 2 books, and removes those files when the guest is purged", async () => {
    const guest = await createDemoUser();
    const guestId = guest._id as Types.ObjectId;
    const app = express();
    app.post("/upload", (_req, res, next) => {
      res.locals.authenticatedRoles = ["demo"];
      asyncLocalStorage.run({ loggedInUserId: String(guestId) }, () => next());
    }, limitReaderUploads, (_req, res) => { res.sendStatus(204); });
    app.use(errorHandler);
    const files = mongoose.connection.collection("reader_files.files");
    const upload = async () => {
      const fileId = new Types.ObjectId();
      await files.insertOne({ _id: fileId, filename: "own.epub", metadata: { userId: String(guestId) } });
      await ReaderBookModel.collection.insertOne({ userId: guestId, title: "Own", filename: "own.epub", size: 1, fileId, originalFileId: fileId });
      return fileId;
    };

    // The copied template book does not count toward the limit.
    expect((await request(app).post("/upload")).status).toBe(204);
    const uploaded = [await upload()];
    expect((await request(app).post("/upload")).status).toBe(204);
    uploaded.push(await upload());
    const blocked = await request(app).post("/upload");
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toMatch(/up to 2 uploaded books/);

    await UserModel.collection.updateOne({ _id: guestId }, { $set: { demoExpiresAt: new Date(0) } });
    await purgeExpiredDemoUsers();
    expect(await files.countDocuments({ _id: { $in: uploaded } })).toBe(0);
  });

  it("purges expired guests and everything they own, but not the template", async () => {
    await purgeExpiredDemoUsers();
    expect(await UserModel.collection.countDocuments({ roles: "demo", demoExpiresAt: { $lt: new Date() } })).toBe(0);
    expect(await BookModel.collection.countDocuments({ name: "Demo novel" })).toBe(1);
    expect(await ReaderAnnotationModel.collection.countDocuments({ bookId: readerBookId })).toBe(1);
  });

  it("keeps a visit record after the guest is deleted", async () => {
    const guest = await createDemoUser();
    const guestId = guest._id as Types.ObjectId;
    await UserModel.collection.updateOne({ _id: guestId }, { $set: { demoExpiresAt: new Date(0) } });
    await purgeExpiredDemoUsers();
    expect(await UserModel.collection.countDocuments({ _id: guestId })).toBe(0);
    const visit = await DemoVisitModel.findOne({ username: guest.username }).lean();
    expect(visit?.startedAt).toBeInstanceOf(Date);
    await DemoVisitModel.deleteMany({ username: /^guest-/ });
  });
});
