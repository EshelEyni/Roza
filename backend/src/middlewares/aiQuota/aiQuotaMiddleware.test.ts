import express from "express";
import request from "supertest";
import { connectToTestDB, disconnectFromTestDB } from "../../services/test/testDBService";
import { errorHandler } from "../../services/error/errorService";
import { AiUsageModel, aiQuota, aiSpendBudget, translationCharge } from "./aiQuotaMiddleware";

function withRoles(roles: string[]) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use((_req, res, next) => { res.locals.authenticatedRoles = roles; next(); });
  return app;
}

function appFor(roles: string[]) {
  const app = withRoles(roles);
  app.post("/ask", aiQuota, (req, res) => { res.sendStatus(req.query.fail ? 502 : 200); });
  app.use(errorHandler);
  return app;
}

const ask = (app: express.Express, ip: string, fail = false) =>
  request(app).post("/ask" + (fail ? "?fail=1" : "")).set("X-Forwarded-For", ip);

beforeAll(connectToTestDB);
beforeEach(async () => {
  await AiUsageModel.deleteMany({});
  delete process.env.PUBLIC_AI_DAILY_USD_TOTAL;
  delete process.env.TRANSLATE_MONTHLY_CHARS_CAP;
});
afterAll(async () => {
  await AiUsageModel.deleteMany({});
  await disconnectFromTestDB();
});

describe("daily AI request count", () => {
  it("allows 3 requests per IP per day for visitors", async () => {
    const app = appFor(["demo"]);
    for (let i = 0; i < 3; i++) expect((await ask(app, "203.0.113.1")).status).toBe(200);
    const blocked = await ask(app, "203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/3 AI requests/);
    expect((await ask(app, "203.0.113.2")).status).toBe(200);
  });

  it("does not count failed requests", async () => {
    const app = appFor(["user"]);
    for (let i = 0; i < 4; i++) expect((await ask(app, "203.0.113.3", true)).status).toBe(502);
    // Let the refunds from the finish handlers land.
    await new Promise(resolve => setTimeout(resolve, 200));
    expect((await ask(app, "203.0.113.3")).status).toBe(200);
  });

  it("does not limit admins", async () => {
    const app = appFor(["admin"]);
    for (let i = 0; i < 7; i++) expect((await ask(app, "203.0.113.7")).status).toBe(200);
  });
});

describe("daily AI dollar budget", () => {
  // Each call reserves, then settles with the real usage. Status 429 means the budget refused.
  function spendApp(roles: string[]) {
    const app = withRoles(roles);
    app.post("/spend", async (req, res, next) => {
      const budget = aiSpendBudget(req, res);
      try {
        const { reserveIn, reserveOut, usedIn, usedOut } = req.body as Record<string, number>;
        const reserved = await budget?.reserve(reserveIn, reserveOut);
        if (budget && reserved !== undefined)
          await budget.settle(reserved, usedIn === undefined ? undefined : { input_tokens: usedIn, output_tokens: usedOut });
        res.json({ limited: !!budget });
      } catch (error) { next(error); }
    });
    app.use(errorHandler);
    return app;
  }
  const spend = (app: express.Express, ip: string, body: Record<string, number>) =>
    request(app).post("/spend").set("X-Forwarded-For", ip).send(body);
  const totalMicroUsd = async () =>
    (await AiUsageModel.findOne({ key: /^spend:global:/ }).lean())?.count ?? 0;

  it("charges the real cost, not the reservation", async () => {
    const app = spendApp(["user"]);
    // Reserve up to $0.10, but really use 10,000 input and 500 output tokens.
    const response = await spend(app, "192.0.2.1", { reserveIn: 240_000, reserveOut: 4000, usedIn: 10_000, usedOut: 500 });
    expect(response.status).toBe(200);
    // 10,000 × $0.40/M + 500 × $1.60/M = $0.0048.
    expect(await totalMicroUsd()).toBe(4800);
  });

  it("keeps the full reservation when usage is unknown", async () => {
    await spend(spendApp(["user"]), "192.0.2.2", { reserveIn: 100_000, reserveOut: 0 });
    expect(await totalMicroUsd()).toBe(40_000);
  });

  it("stops one visitor at $0.25 a day", async () => {
    const app = spendApp(["demo"]);
    // Each call reserves $0.10 and keeps it.
    expect((await spend(app, "192.0.2.3", { reserveIn: 250_000, reserveOut: 0 })).status).toBe(200);
    expect((await spend(app, "192.0.2.3", { reserveIn: 250_000, reserveOut: 0 })).status).toBe(200);
    const blocked = await spend(app, "192.0.2.3", { reserveIn: 250_000, reserveOut: 0 });
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/AI allowance/);
    expect(await totalMicroUsd()).toBe(200_000);
  });

  it("stops all visitors at the shared daily total", async () => {
    process.env.PUBLIC_AI_DAILY_USD_TOTAL = "0.15";
    const app = spendApp(["demo"]);
    expect((await spend(app, "192.0.2.4", { reserveIn: 250_000, reserveOut: 0 })).status).toBe(200);
    const blocked = await spend(app, "192.0.2.5", { reserveIn: 250_000, reserveOut: 0 });
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/AI budget/);
    expect(await totalMicroUsd()).toBe(100_000);
  });

  it("does not limit admins", async () => {
    const response = await spend(spendApp(["admin"]), "192.0.2.6", { reserveIn: 10_000_000, reserveOut: 0 });
    expect(response.status).toBe(200);
    expect(response.body.limited).toBe(false);
  });
});

describe("translation budget", () => {
  function translateApp(roles: string[]) {
    const app = withRoles(roles);
    app.post("/translate", async (req, res, next) => {
      try {
        await translationCharge(req, res)(Number(req.query.chars));
        res.sendStatus(200);
      } catch (error) { next(error); }
    });
    app.use(errorHandler);
    return app;
  }
  const translate = (app: express.Express, ip: string, chars: number) =>
    request(app).post("/translate?chars=" + chars).set("X-Forwarded-For", ip);
  const monthTotal = async () =>
    (await AiUsageModel.findOne({ key: /^translate:month:/ }).lean())?.count ?? 0;

  it("stops a visitor after 2,000 characters a day", async () => {
    const app = translateApp(["user"]);
    expect((await translate(app, "198.51.100.1", 1500)).status).toBe(200);
    const blocked = await translate(app, "198.51.100.1", 600);
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/translation allowance/);
    // The refused characters are not kept, so a smaller request still fits.
    expect((await translate(app, "198.51.100.1", 500)).status).toBe(200);
    expect((await translate(app, "198.51.100.2", 1500)).status).toBe(200);
  });

  it("stops visitors at the monthly free-tier cap, counting admin use too", async () => {
    process.env.TRANSLATE_MONTHLY_CHARS_CAP = "1000";
    expect((await translate(translateApp(["admin"]), "198.51.100.3", 900)).status).toBe(200);
    const blocked = await translate(translateApp(["demo"]), "198.51.100.4", 200);
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/this month's free limit/);
    expect(await monthTotal()).toBe(900);
  });

  it("never blocks admins", async () => {
    process.env.TRANSLATE_MONTHLY_CHARS_CAP = "10";
    expect((await translate(translateApp(["admin"]), "198.51.100.5", 50_000)).status).toBe(200);
    expect(await monthTotal()).toBe(50_000);
  });
});
