import express from "express";
import request from "supertest";
import { connectToTestDB, disconnectFromTestDB } from "../../services/test/testDBService";
import { errorHandler } from "../../services/error/errorService";
import { AiUsageModel, aiQuota } from "./aiQuotaMiddleware";

function appFor(roles: string[]) {
  const app = express();
  app.set("trust proxy", 1);
  app.use((_req, res, next) => { res.locals.authenticatedRoles = roles; next(); });
  app.post("/ask", aiQuota, (req, res) => { res.sendStatus(req.query.fail ? 502 : 200); });
  app.use(errorHandler);
  return app;
}

const ask = (app: express.Express, ip: string, fail = false) =>
  request(app).post("/ask" + (fail ? "?fail=1" : "")).set("X-Forwarded-For", ip);

describe("daily AI quota", () => {
  beforeAll(connectToTestDB);
  beforeEach(async () => {
    await AiUsageModel.deleteMany({});
    delete process.env.PUBLIC_AI_DAILY_LIMIT_TOTAL;
  });
  afterAll(async () => {
    await AiUsageModel.deleteMany({});
    await disconnectFromTestDB();
  });

  it("allows 5 requests per IP per day for visitors", async () => {
    const app = appFor(["demo"]);
    for (let i = 0; i < 5; i++) expect((await ask(app, "203.0.113.1")).status).toBe(200);
    const blocked = await ask(app, "203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/5 AI requests/);
    expect((await ask(app, "203.0.113.2")).status).toBe(200);
  });

  it("does not count failed requests", async () => {
    const app = appFor(["user"]);
    for (let i = 0; i < 6; i++) expect((await ask(app, "203.0.113.3", true)).status).toBe(502);
    // Let the refunds from the finish handlers land.
    await new Promise(resolve => setTimeout(resolve, 200));
    expect((await ask(app, "203.0.113.3")).status).toBe(200);
  });

  it("stops all visitors at the shared daily total", async () => {
    process.env.PUBLIC_AI_DAILY_LIMIT_TOTAL = "2";
    const app = appFor(["demo"]);
    expect((await ask(app, "203.0.113.4")).status).toBe(200);
    expect((await ask(app, "203.0.113.5")).status).toBe(200);
    expect((await ask(app, "203.0.113.6")).status).toBe(429);
  });

  it("does not limit admins", async () => {
    const app = appFor(["admin"]);
    for (let i = 0; i < 7; i++) expect((await ask(app, "203.0.113.7")).status).toBe(200);
  });
});
