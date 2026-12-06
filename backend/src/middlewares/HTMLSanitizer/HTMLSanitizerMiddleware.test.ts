import requestSanitizer, { isBookContentWrite } from "./HTMLSanitizerMiddleware";
import { Request, Response, NextFunction } from "express";

const mockRequest = (body = {}, params = {}, query = {}) => {
  return {
    body,
    params,
    query,
  } as Request;
};

const mockResponse = () => {
  const res = {} as Response;
  return res;
};

const mockNext = jest.fn() as NextFunction;

describe("requestSanitizer Middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should sanitize request body", () => {
    const req = mockRequest({ key: "<script>Alert('XSS Attack!')</script>" });
    requestSanitizer(req, mockResponse(), mockNext);
    expect(req.body.key).not.toContain("<script>");
    expect(mockNext).toHaveBeenCalled();
  });

  it("should sanitize request body recursively", () => {
    const req = mockRequest({
      key: "<script>Alert('XSS Attack!')</script>",
      nested: {
        key: "<script>Alert('XSS Attack!')</script>",
      },
    });
    requestSanitizer(req, mockResponse(), mockNext);
    expect(req.body.key).not.toContain("<script>");
    expect(req.body.nested.key).not.toContain("<script>");
    expect(mockNext).toHaveBeenCalled();
  });

  it("should sanitize request params", () => {
    const req = mockRequest({}, { key: "<script>Alert('XSS Attack!')</script>" });
    requestSanitizer(req, mockResponse(), mockNext);
    expect(req.params.key).not.toContain("<script>");
    expect(mockNext).toHaveBeenCalled();
  });

  it("should sanitize request query", () => {
    const req = mockRequest({}, {}, { key: "<script>Alert('XSS Attack!')</script>" });
    requestSanitizer(req, mockResponse(), mockNext);
    expect(req.query.key).not.toContain("<script>");
    expect(mockNext).toHaveBeenCalled();
  });

  it("should pass through request if no string fields to sanitize", () => {
    const req = mockRequest();
    requestSanitizer(req, mockResponse(), mockNext);
    expect(mockNext).toHaveBeenCalled();
  });

  // Studio autosave used to turn "Tom & Jerry" into "Tom &amp; Jerry" in chapter text.
  describe("Writing Studio book content", () => {
    const id = "6b15a335bc63853c3d5db00d";
    const text = "Q3 Alignment & Good Vibes <3 > 2";
    const bookRequest = (method: string, path: string) =>
      ({
        method,
        path,
        params: {},
        query: {},
        body: {
          updatedAt: "2026-12-06T10:00:00.000Z",
          changes: [{ set: { text: [{ type: "paragraph", children: [{ text, bold: true }] }] } }],
          name: text,
        },
      }) as unknown as Request;

    it.each([
      ["PATCH", `/api/book/${id}/changes`],
      ["PATCH", `/api/book/${id}`],
      ["POST", "/api/book"],
    ])("keeps &, < and > unchanged on %s %s", (method, path) => {
      const req = bookRequest(method, path);
      requestSanitizer(req, mockResponse(), mockNext);
      expect(req.body.changes[0].set.text[0].children[0].text).toBe(text);
      expect(req.body.name).toBe(text);
      expect(mockNext).toHaveBeenCalled();
    });

    it("matches only the book write routes", () => {
      expect(isBookContentWrite("PATCH", `/api/book/${id}/changes/`)).toBe(true);
      expect(isBookContentWrite("GET", `/api/book/${id}`)).toBe(false);
      expect(isBookContentWrite("DELETE", `/api/book/${id}`)).toBe(false);
      expect(isBookContentWrite("PATCH", `/api/book/${id}/audiobook/narrator`)).toBe(false);
      expect(isBookContentWrite("PATCH", "/api/book/not-an-id")).toBe(false);
      expect(isBookContentWrite("PATCH", `/api/book-review/${id}`)).toBe(false);
    });

    it("still sanitizes other routes", () => {
      const req = { ...bookRequest("PATCH", `/api/book-review/${id}`) } as Request;
      requestSanitizer(req, mockResponse(), mockNext);
      expect(req.body.name).toBe("Q3 Alignment &amp; Good Vibes &lt;3 &gt; 2");
    });
  });
});
