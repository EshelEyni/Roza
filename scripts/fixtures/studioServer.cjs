const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { applySave, manuscriptsPage } = require("./bookSaveMock.cjs");

const root = path.resolve(__dirname, "../..");

/** The real app with one book, against a mock API. `api.book` is what the server has saved.
 * `respond` can answer an API request first, by returning true. */
async function startStudioServer(initial, { respond } = {}) {
  const { createServer } = await import(pathToFileURL(path.join(root, "frontend/node_modules/vite/dist/node/index.js")));
  const { default: react } = await import(pathToFileURL(path.join(root, "frontend/node_modules/@vitejs/plugin-react/dist/index.mjs")));
  const deps = ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "slate", "slate-react", "slate-history",
    "@dnd-kit/core", "@dnd-kit/sortable", "react-icons", "i18next", "react-i18next", "axios"];
  const server = await createServer({
    configFile: false,
    appType: "custom",
    root,
    publicDir: path.join(root, "frontend/public"),
    cacheDir: path.join(root, ".studio-test-cache"),
    plugins: [react()],
    css: {
      postcss: {
        plugins: [
          require("../../frontend/node_modules/tailwindcss")({
            ...require("../../frontend/tailwind.config.cjs"),
            content: [path.join(root, "frontend/src/**/*.{ts,tsx}")],
          }),
          require("../../frontend/node_modules/autoprefixer"),
        ],
      },
    },
    resolve: {
      alias: deps.map(name => ({ find: name, replacement: path.join(root, "frontend/node_modules", name).replaceAll("\\", "/") })),
    },
    optimizeDeps: { entries: ["scripts/fixtures/writing-studio.tsx"] },
    server: { host: "127.0.0.1", port: 0, fs: { allow: [root, path.join(root, "frontend/node_modules"), "C:/dev/Roza/frontend/node_modules"] } },
  });
  const userId = initial.userId;
  const api = { book: structuredClone(initial), saves: [] };
  server.middlewares.use("/api/", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const send = data => res.end(JSON.stringify({ status: "success", data }));
    if (respond && (await respond(req, res, send))) return;
    if (req.url.startsWith("/reader")) return send({ enabled: false });
    if (req.url.startsWith("/book/manuscripts")) return send(manuscriptsPage([api.book]));
    if (req.url.startsWith("/auth") || req.url.startsWith("/user")) return send({ id: userId, language: "en", roles: ["admin"] });
    if (req.method === "PATCH") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const incoming = JSON.parse(raw);
      api.saves.push(incoming);
      const previousUpdatedAt = api.book.updatedAt;
      api.book = { ...applySave(api.book, incoming), updatedAt: new Date(Date.parse(previousUpdatedAt) + 1000).toISOString() };
      return send({ id: api.book.id, updatedAt: api.book.updatedAt, wordGoal: api.book.wordGoal, previousUpdatedAt });
    }
    if (/^\/book\/[a-f0-9]{24}\/version/.test(req.url)) return send({ id: api.book.id, updatedAt: api.book.updatedAt });
    if (/^\/book\/[a-f0-9]{24}/.test(req.url)) return send(api.book);
    return send([api.book]);
  });
  server.middlewares.use(async (req, res) => {
    if (req.url.startsWith("/.well-known/")) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("Content-Type", "text/html");
    res.end(await server.transformIndexHtml(req.url,
      '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}*{box-sizing:border-box}</style></head><body><div id="root"></div><script type="module" src="/scripts/fixtures/writing-studio.tsx"></script></body></html>'));
  });
  await server.listen();
  return { server, api, base: server.resolvedUrls.local[0] };
}

module.exports = { startStudioServer };
