import mongoose, { Types } from "mongoose";
import type { RequestHandler } from "express";
import { ReaderBookModel } from "../../models/reader/readerBookModel";
import { AppError } from "../error/errorService";
import { getLoggedInUserIdFromReq } from "../ALSService";

/** How many EPUBs each role may keep. Admins have no limit. Starter books do not count. */
export function readerUploadLimit(roles: unknown): number | null {
  if (!Array.isArray(roles) || roles.includes("admin")) return null;
  if (roles.includes("demo")) return Number(process.env.DEMO_UPLOAD_LIMIT) || 2;
  return Number(process.env.USER_UPLOAD_LIMIT) || 6;
}

/** IDs of the EPUB files a user uploaded. Starter and demo-template books use other accounts' files. */
export async function uploadedFileIds(userId: Types.ObjectId | string) {
  const files = await mongoose.connection.collection("reader_files.files")
    .find({ "metadata.userId": String(userId) }, { projection: { _id: 1 } }).toArray();
  return files.map(file => file._id);
}

/** How many books a user uploaded. Archived books count until they are deleted for good. */
export async function uploadedBookCount(userId: Types.ObjectId | string) {
  const ids = await uploadedFileIds(userId);
  if (!ids.length) return 0;
  return ReaderBookModel.collection.countDocuments({
    userId: new Types.ObjectId(String(userId)),
    originalFileId: { $in: ids },
  });
}

/** Rejects an upload when the user already keeps as many uploaded books as their role allows. */
export const limitReaderUploads: RequestHandler = async (_req, res, next) => {
  try {
    const limit = readerUploadLimit(res.locals.authenticatedRoles);
    if (limit === null) return next();
    if (await uploadedBookCount(getLoggedInUserIdFromReq()) >= limit)
      return next(new AppError(
        `You can keep up to ${limit} uploaded books. Delete one for good to add another.`, 403));
    next();
  } catch (error) {
    next(error);
  }
};
