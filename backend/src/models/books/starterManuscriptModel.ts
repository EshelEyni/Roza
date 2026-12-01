import { Schema, model } from "mongoose";

// Shared starter manuscripts. No account owns them. Every new user and demo guest
// gets their own copy. `book` is a complete Writing Studio book without a userId.
const schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    order: { type: Number, default: 0 },
    book: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export const StarterManuscriptModel = model("StarterManuscript", schema, "starter_manuscripts");
