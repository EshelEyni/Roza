/* eslint-disable @typescript-eslint/no-explicit-any */
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { User } from "../../../../shared/types/user";
import router from "./userRouter";
import { errorHandler } from "../../services/error/errorService";
import { connectToTestDB, disconnectFromTestDB } from "../../services/test/testDBService";
import {
  createTestUser,
  deleteTestUser,
  getLoginTokenStrForTest,
} from "../../services/test/testUtilService";
import { assertUser } from "../../services/test/testAssertionService";
import setupAsyncLocalStorage from "../../middlewares/setupALS/setupALSMiddleware";

const app = express();
app.use(cookieParser());
app.use(express.json());
app.all("*", setupAsyncLocalStorage);
app.use(router);
app.use(errorHandler);

describe("User Router: GET Actions", () => {
  let testLoggedInUser: User, token: string;

  beforeAll(async () => {
    await connectToTestDB();
    testLoggedInUser = await createTestUser({ isAdmin: true });
    token = getLoginTokenStrForTest(testLoggedInUser.id);
  });

  afterAll(async () => {
    await deleteTestUser(testLoggedInUser.id);
    await disconnectFromTestDB();
  });

  it("hides user lookups from non-admins, because they expose emails", async () => {
    const regular = await createTestUser({});
    const regularToken = getLoginTokenStrForTest(regular.id);
    for (const path of ["/", "/" + regular.id, "/username/" + regular.username]) {
      expect((await request(app).get(path).set("Cookie", [regularToken])).statusCode).toBe(403);
    }
    await deleteTestUser(regular.id);
  });

  describe("GET /", () => {
    afterEach(() => {
      jest.clearAllMocks();
    });

    it("should return 200 and an array of users if users match the query", async () => {
      const res = await request(app).get("/").set("Cookie", [token]);
      expect(res.statusCode).toEqual(200);
      expect(res.body).toEqual({
        status: "success",
        requestedAt: expect.any(String),
        results: expect.any(Number),
        data: expect.any(Array),
      });
      const users = res.body.data;
      expect(users.length).toBeGreaterThan(0);
      users.forEach(assertUser);
    });
  });

  describe("GET /:id", () => {
    afterEach(() => {
      jest.clearAllMocks();
    });

    it("should return 200 and a user if a user with the given ID exists", async () => {
      const res = await request(app).get(`/${testLoggedInUser.id}`).set("Cookie", [token]);
      expect(res.statusCode).toEqual(200);
      const user = res.body.data;
      assertUser(user);
      expect(user.username).toEqual(testLoggedInUser.username);
      expect(user.email).toEqual(testLoggedInUser.email);
    });
  });

  describe("GET /username/:username", () => {
    it("should return 200 and the user data if the user is found", async () => {
      const res = await request(app)
        .get(`/username/${testLoggedInUser.username}`)
        .set("Cookie", [token]);
      expect(res.statusCode).toEqual(200);
      const user = res.body.data;
      assertUser(user);
      expect(user.username).toEqual(testLoggedInUser.username);
      expect(user.email).toEqual(testLoggedInUser.email);
    });
  });
});
