import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Schema, model } from "mongoose";
import { canAccessFeature } from "../../config/featureAccess";
import { AppError } from "../../services/error/errorService";

// Public visitors (users and demo guests) share a small daily OpenAI budget.
// Admins skip it. Counts live in Mongo so a restart does not reset them.
const aiUsageSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
aiUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AiUsageModel = model("AiUsage", aiUsageSchema, "ai_usage");

export function aiLimits() {
  return {
    perIp: Number(process.env.PUBLIC_AI_DAILY_LIMIT_PER_IP) || 5,
    global: Number(process.env.PUBLIC_AI_DAILY_LIMIT_TOTAL) || 300,
  };
}

function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function nextUtcMidnight(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

function ipKey(req: Request) {
  return "ip:" + (req.ip || "unknown") + ":" + utcDay();
}

const globalKey = () => "global:" + utcDay();

async function bump(key: string, by: number) {
  const doc = await AiUsageModel.findOneAndUpdate(
    { key },
    { $inc: { count: by }, $setOnInsert: { expiresAt: new Date(nextUtcMidnight().getTime() + 86_400_000) } },
    { upsert: true, new: true },
  ).lean();
  return doc?.count ?? 0;
}

export function hasUnlimitedAi(res: Response) {
  return canAccessFeature("aiUnlimited", res.locals.authenticatedRoles);
}

/** Counts one AI request against the visitor's IP and the shared daily total. Failed requests are refunded. */
export const aiQuota: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  if (hasUnlimitedAi(res)) return next();
  try {
    const limits = aiLimits();
    const ip = ipKey(req);
    const used = await bump(ip, 1);
    if (used > limits.perIp) {
      await bump(ip, -1);
      return next(new AppError(
        `You have used all ${limits.perIp} AI requests for today. They reset at midnight UTC.`, 429));
    }
    const total = await bump(globalKey(), 1);
    if (total > limits.global) {
      await Promise.all([bump(ip, -1), bump(globalKey(), -1)]);
      return next(new AppError("The demo has reached today's AI limit. Please try again tomorrow.", 429));
    }
    res.on("finish", () => {
      if (res.statusCode >= 400) void Promise.all([bump(ip, -1), bump(globalKey(), -1)]).catch(() => undefined);
    });
    next();
  } catch (error) {
    next(error);
  }
};

/** How many AI requests this visitor has left today. Null means unlimited. */
export async function aiRemaining(req: Request, res: Response) {
  if (hasUnlimitedAi(res)) return null;
  const doc = await AiUsageModel.findOne({ key: ipKey(req) }).lean();
  return { limit: aiLimits().perIp, remaining: Math.max(0, aiLimits().perIp - (doc?.count ?? 0)) };
}
