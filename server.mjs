import http from "node:http";
import fs from "node:fs/promises";
const root = new URL(".", import.meta.url),
  mount = process.env.BASE_PATH ?? "/";
if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(mount))
  throw new Error("Invalid mount path.");
const paths = new Set([
  "index.html",
  "src/app.js",
  "src/model.js",
  "src/tiles.js",
  "src/demo.js",
  "src/style.css",
  "assets/rainline-hero.jpg",
  "assets/rainline-loop.webp",
  "src/copy.js",
  "docs/mark.svg",
  "examples/breakwater.tileforge.json",
]);
const types = {
  jpg: "image/jpeg",
  webp: "image/webp",
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  json: "application/json",
};
const server = http.createServer(async (req, res) => {
  try {
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, {
        Allow: "GET, HEAD",
      });
      return res.end();
    }
    const p = new URL(req.url, "http://127.0.0.1").pathname;
    const file = p.startsWith(mount)
      ? p.slice(mount.length) || "index.html"
      : "";
    if (!paths.has(file)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const data = await fs.readFile(new URL(file, root));
    res.writeHead(200, {
      "Content-Type": types[file.split(".").pop()],
      "X-Content-Type-Options": "nosniff",
      "Content-Length": data.length,
      "Cache-Control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(400);
    res.end("Bad request");
  }
});
server.listen(Number(process.env.PORT ?? 4197), "127.0.0.1", () =>
  console.log("TileForge: http://127.0.0.1:" + server.address().port + mount),
);
