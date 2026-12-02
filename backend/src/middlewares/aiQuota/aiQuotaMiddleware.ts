import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Schema, model } from "mongoose";
import { canAccessFeature } from "../../config/featureAccess";
import { AppError } from "../../services/error/errorService";
import type { ReaderAiBudget, ReaderAiUsage } from "../../services/reader/readerAiService";

// Non-admins (users and demo guests) share small daily budgets for paid APIs.
// Admins skip them. Counts live in Mongo so a restart does not reset them.
const aiUsageSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
aiUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AiUsageModel = model("AiUsage", aiUsageSchema, "ai_usage");

export function aiLimits() {
  return {
    perIp: Number(process.env.PUBLIC_AI_DAILY_LIMIT_PER_IP) || 3,
  };
}

/**
 * OpenAI dollar budgets for non-admins. Prices are for gpt-4.1-mini, in USD per 1M tokens.
 * Spending is stored in micro-dollars (millionths of a dollar).
 */
export function aiSpendLimits() {
  return {
    perIpUsd: Number(process.env.PUBLIC_AI_DAILY_USD_PER_IP) || 0.25,
    totalUsd: Number(process.env.PUBLIC_AI_DAILY_USD_TOTAL) || 2,
    inputUsdPerM: Number(process.env.PUBLIC_AI_INPUT_USD_PER_M) || 0.4,
    outputUsdPerM: Number(process.env.PUBLIC_AI_OUTPUT_USD_PER_M) || 1.6,
  };
}

/** Non-admins always use this cheap model, whatever the server default is. */
export const PUBLIC_AI_MODEL = "gpt-4.1-mini";
/** Non-admin chat answers may call OpenAI at most this many extra times for book tools. */
export const PUBLIC_AI_MAX_ROUNDS = 4;

/**
 * Google gives 500,000 free characters a month. The monthly cap counts everyone,
 * admins included, and leaves a buffer below the free amount.
 */
export function translationLimits() {
  return {
    perIp: Number(process.env.PUBLIC_TRANSLATE_DAILY_CHARS_PER_IP) || 2000,
    monthlyTotal: Number(process.env.TRANSLATE_MONTHLY_CHARS_CAP) || 450_000,
    maxPassageChars: 2000,
  };
}

function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function nextUtcMidnight(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

function nextUtcMonth(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

function ipKey(req: Request) {
  return "ip:" + (req.ip || "unknown") + ":" + utcDay();
}

const spendIpKey = (req: Request) => "spend:" + ipKey(req);
const spendTotalKey = () => "spend:global:" + utcDay();
const translateIpKey = (req: Request) => "translate:" + ipKey(req);
const translateMonthKey = () => "translate:month:" + new Date().toISOString().slice(0, 7);

const DAY_MS = 86_400_000;

async function bump(key: string, by: number, expiresAt = new Date(nextUtcMidnight().getTime() + DAY_MS)) {
  const doc = await AiUsageModel.findOneAndUpdate(
    { key },
    { $inc: { count: by }, $setOnInsert: { expiresAt } },
    { upsert: true, new: true },
  ).lean();
  return doc?.count ?? 0;
}

export function hasUnlimitedAi(res: Response) {
  return canAccessFeature("aiUnlimited", res.locals.authenticatedRoles);
}

/** Counts one AI request against the visitor's IP. Failed requests are refunded. */
export const aiQuota: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  if (hasUnlimitedAi(res)) return next();
  try {
    const limits = aiLimits();
    const ip = ipKey(req);
    if (await bump(ip, 1) > limits.perIp) {
      await bump(ip, -1);
      return next(new AppError(
        `You have used all ${limits.perIp} AI requests for today. They reset at midnight UTC.`, 429));
    }
    res.on("finish", () => {
      if (res.statusCode >= 400) void bump(ip, -1).catch(() => undefined);
    });
    next();
  } catch (error) {
    next(error);
  }
};

function costMicroUsd(inputTokens: number, outputTokens: number) {
  const limits = aiSpendLimits();
  // tokens × (USD per 1M tokens) = micro-dollars.
  return Math.ceil(inputTokens * limits.inputUsdPerM + outputTokens * limits.outputUsdPerM);
}

/**
 * A dollar budget for one non-admin request. Before each OpenAI call it reserves the
 * most that call can cost, so the daily caps hold even with many requests at once.
 * After the call it replaces the reservation with the real cost. Admins get undefined.
 */
export function aiSpendBudget(req: Request, res: Response): ReaderAiBudget | undefined {
  if (hasUnlimitedAi(res)) return undefined;
  const ip = spendIpKey(req);
  const total = spendTotalKey();
  return {
    async reserve(maxInputTokens: number, maxOutputTokens: number) {
      const limits = aiSpendLimits();
      const cost = costMicroUsd(maxInputTokens, maxOutputTokens);
      if (await bump(ip, cost) > limits.perIpUsd * 1_000_000) {
        await bump(ip, -cost);
        throw new AppError("You have used today's AI allowance. It resets at midnight UTC.", 429);
      }
      if (await bump(total, cost) > limits.totalUsd * 1_000_000) {
        await Promise.all([bump(ip, -cost), bump(total, -cost)]);
        throw new AppError("The demo has reached today's AI budget. Please try again tomorrow.", 429);
      }
      return cost;
    },
    // Without usage (a timeout or lost connection) the full reservation stays counted.
    async settle(reserved: number, usage?: ReaderAiUsage) {
      if (!usage) return;
      const difference = costMicroUsd(usage.input_tokens ?? 0, usage.output_tokens ?? 0) - reserved;
      if (difference) await Promise.all([bump(ip, difference), bump(total, difference)]);
    },
  };
}

/**
 * Returns a function that charges Google Translate characters. Every caller counts
 * toward the monthly total. Only non-admins are blocked by the daily and monthly caps.
 */
export function translationCharge(req: Request, res: Response) {
  const unlimited = hasUnlimitedAi(res);
  return async (chars: number) => {
    const limits = translationLimits();
    const month = translateMonthKey();
    if (unlimited) {
      await bump(month, chars, nextUtcMonth(new Date(Date.now() + 32 * DAY_MS)));
      return;
    }
    const ip = translateIpKey(req);
    if (await bump(ip, chars) > limits.perIp) {
      await bump(ip, -chars);
      throw new AppError("You have used today's translation allowance. It resets at midnight UTC.", 429);
    }
    if (await bump(month, chars, nextUtcMonth(new Date(Date.now() + 32 * DAY_MS))) > limits.monthlyTotal) {
      await Promise.all([bump(ip, -chars), bump(month, -chars)]);
      throw new AppError("Translation has reached this month's free limit. It comes back on the 1st.", 429);
    }
  };
}

/** How many AI requests this visitor has left today. Null means unlimited. */
export async function aiRemaining(req: Request, res: Response) {
  if (hasUnlimitedAi(res)) return null;
  const doc = await AiUsageModel.findOne({ key: ipKey(req) }).lean();
  return { limit: aiLimits().perIp, remaining: Math.max(0, aiLimits().perIp - (doc?.count ?? 0)) };
}
