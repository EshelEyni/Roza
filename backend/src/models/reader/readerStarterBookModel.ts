import { Schema, model } from "mongoose";

// The shared starter library: one stored copy of each default book.
// New users and demo guests get their own reader book that points at these files.
const schema = new Schema(
  {
    title: { type: String, required: true },
    author: { type: String, default: "" },
    cover: { type: String, default: "" },
    filename: { type: String, required: true, unique: true },
    size: { type: Number, required: true },
    fileId: { type: Schema.Types.ObjectId, required: true },
    originalFileId: { type: Schema.Types.ObjectId, required: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const ReaderStarterBookModel = model("ReaderStarterBook", schema, "reader_starter_books");
