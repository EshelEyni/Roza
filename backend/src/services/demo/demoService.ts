import crypto from "crypto";
import mongoose, { Types, type Model } from "mongoose";
import type { RequestHandler } from "express";
import { AppError } from "../error/errorService";
import { getLoggedInUserIdFromReq } from "../ALSService";
import { UserModel } from "../../models/user/userModel";
import { BookModel } from "../../models/books/bookModel";
import { ReaderBookModel } from "../../models/reader/readerBookModel";
import { ReaderAnnotationModel } from "../../models/reader/readerAnnotationModel";
import { ReaderFlagModel } from "../../models/reader/readerFlagModel";
import { ReaderDocumentModel } from "../../models/reader/readerDocumentModel";
import { ReaderConversationModel } from "../../models/reader/readerConversationModel";
import { ReaderLookupModel, ReaderVocabularyModel } from "../../models/reader/readerVocabularyModel";
import { ReaderAiSettingsModel } from "../../models/reader/readerAiSettingsModel";
import { ReaderKeyboardSettingsModel } from "../../models/reader/readerKeyboardSettingsModel";
import { ReaderProgressSettingsModel } from "../../models/reader/readerProgressSettingsModel";
import { logger } from "../logger/loggerService";

export const DEMO_ROLE = "demo";
export const demoUploadLimit = () => Number(process.env.DEMO_UPLOAD_LIMIT) || 2;
export const demoLifetimeMs = () => (Number(process.env.DEMO_LIFETIME_HOURS) || 24) * 60 * 60 * 1000;

// Books and reader books first: their new IDs are needed to remap the records that point at them.
const ownedModels = [
  BookModel,
  ReaderBookModel,
  ReaderAnnotationModel,
  ReaderFlagModel,
  ReaderDocumentModel,
  ReaderConversationModel,
  ReaderVocabularyModel,
  ReaderLookupModel,
  ReaderAiSettingsModel,
  ReaderKeyboardSettingsModel,
  ReaderProgressSettingsModel,
] as unknown as Model<unknown>[];

const idMappedModels = new Set<Model<unknown>>([
  BookModel as unknown as Model<unknown>,
  ReaderBookModel as unknown as Model<unknown>,
]);

function isObjectId(value: unknown): value is Types.ObjectId {
  return !!value && typeof value === "object" && (value as { _bsontype?: string })._bsontype === "ObjectId";
}

/** Replaces every ObjectId found in `ids` anywhere inside a raw document. */
export function remapIds(value: unknown, ids: Map<string, Types.ObjectId>): unknown {
  if (isObjectId(value)) return ids.get(String(value)) ?? value;
  if (Array.isArray(value)) return value.map(item => remapIds(item, ids));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remapIds(item, ids)]));
  }
  return value;
}

/**
 * Copies the template account's Writing Studio and Reading Room data to a guest.
 * Reader EPUB files are shared, not copied. Reader delete only removes a file when no book references it.
 */
async function copyTemplateData(templateId: Types.ObjectId, guestId: Types.ObjectId) {
  const ids = new Map<string, Types.ObjectId>([[String(templateId), guestId]]);
  for (const model of ownedModels) {
    const docs = await model.collection.find({ userId: templateId }).toArray();
    if (!docs.length) continue;
    if (idMappedModels.has(model)) for (const doc of docs) ids.set(String(doc._id), new Types.ObjectId());
    const copies = docs.map(doc => {
      const copy = remapIds(doc, ids) as Record<string, unknown>;
      copy._id = idMappedModels.has(model) ? ids.get(String(doc._id)) : new Types.ObjectId();
      return copy;
    });
    await model.collection.insertMany(copies);
  }
}

async function findTemplateUserId(): Promise<Types.ObjectId | null> {
  const username = process.env.DEMO_TEMPLATE_USERNAME;
  if (!username) return null;
  const template = await UserModel.findOne({ username }).setOptions({ skipHooks: true }).select("_id roles");
  if (!template || template.roles?.includes(DEMO_ROLE)) return null;
  return template._id as Types.ObjectId;
}

/** Creates a temporary guest account with its own copy of the demo content. */
export async function createDemoUser() {
  const suffix = crypto.randomBytes(4).toString("hex");
  const password = crypto.randomBytes(9).toString("base64url").slice(0, 16);
  const user = await UserModel.create({
    username: "guest-" + suffix,
    fullname: "Demo Guest",
    email: `guest-${suffix}@demo.invalid`,
    password,
    passwordConfirm: password,
    roles: [DEMO_ROLE],
    language: "en",
    demoExpiresAt: new Date(Date.now() + demoLifetimeMs()),
  });
  try {
    const templateId = await findTemplateUserId();
    if (templateId) await copyTemplateData(templateId, user._id as Types.ObjectId);
  } catch (error) {
    await deleteDemoUser(user._id as Types.ObjectId);
    throw error;
  }
  return user;
}

/** IDs of the EPUB files a guest uploaded. Books copied from the template use the template's files. */
async function uploadedFileIds(userId: Types.ObjectId | string) {
  const files = await mongoose.connection.collection("reader_files.files")
    .find({ "metadata.userId": String(userId) }, { projection: { _id: 1 } }).toArray();
  return files.map(file => file._id);
}

/** How many books a guest has uploaded (archived ones count until they are deleted). */
export async function demoUploadCount(userId: Types.ObjectId | string) {
  const ids = await uploadedFileIds(userId);
  if (!ids.length) return 0;
  return ReaderBookModel.collection.countDocuments({ userId: new Types.ObjectId(String(userId)), originalFileId: { $in: ids } });
}

/** Lets demo guests upload only a few books of their own. */
export const limitDemoUploads: RequestHandler = async (_req, res, next) => {
  try {
    const roles = res.locals.authenticatedRoles;
    if (!Array.isArray(roles) || !roles.includes(DEMO_ROLE) || roles.includes("admin")) return next();
    const limit = demoUploadLimit();
    if (await demoUploadCount(getLoggedInUserIdFromReq()) >= limit)
      return next(new AppError(`The demo allows up to ${limit} uploaded books. Delete one to add another.`, 403));
    next();
  } catch (error) {
    next(error);
  }
};

async function deleteDemoUser(userId: Types.ObjectId) {
  const fileIds = await uploadedFileIds(userId);
  for (const model of ownedModels) await model.collection.deleteMany({ userId });
  // Remove the guest's own uploads. Never touch files another account's book still uses.
  for (const _id of fileIds) {
    if (await ReaderBookModel.collection.countDocuments({ $or: [{ fileId: _id }, { originalFileId: _id }] }, { limit: 1 })) continue;
    await mongoose.connection.collection("reader_files.chunks").deleteMany({ files_id: _id });
    await mongoose.connection.collection("reader_files.files").deleteOne({ _id });
  }
  await UserModel.collection.deleteOne({ _id: userId, roles: DEMO_ROLE });
}

/** Deletes guest accounts whose time is up, with everything they own. */
export async function purgeExpiredDemoUsers(now = new Date()) {
  const expired = await UserModel.collection
    .find({ roles: DEMO_ROLE, demoExpiresAt: { $lt: now } }, { projection: { _id: 1 } })
    .toArray();
  for (const { _id } of expired) await deleteDemoUser(_id as Types.ObjectId);
  return expired.length;
}

export function isDemoExpired(user: { roles?: unknown; demoExpiresAt?: Date | null }) {
  return Array.isArray(user.roles) && user.roles.includes(DEMO_ROLE) &&
    (!user.demoExpiresAt || user.demoExpiresAt.getTime() < Date.now());
}

export function startDemoCleanup(intervalMs = 60 * 60 * 1000) {
  const run = () =>
    purgeExpiredDemoUsers()
      .then(count => count && logger.info(`Removed ${count} expired demo accounts.`))
      .catch(error => logger.error("Demo cleanup failed:", error));
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return run;
}
