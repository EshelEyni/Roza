import { Schema, model } from "mongoose";

// One record per demo start, kept after the guest account is deleted.
// It only counts visits, so it stores no IP or other personal data.
const demoVisitSchema = new Schema({
  username: { type: String, required: true },
  startedAt: { type: Date, required: true, default: Date.now, index: true },
});

export const DemoVisitModel = model("DemoVisit", demoVisitSchema, "demo_visits");
