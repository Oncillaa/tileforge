/**
 * Make one self-contained HTML artifact without a framework or a package download.
 * This intentionally supports only this app's named local imports/exports, not arbitrary modules.
 */
import fs from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const root = fileURLToPath(new URL("../", import.meta.url));
const files = ["model", "tiles", "copy", "demo", "app"];
const jsChunks = [];
const modules = new Set();
for (const name of files) {
  let code = await fs.readFile(resolve(root, "src/" + name + ".js"), "utf8");
  code = code.replace(
    /^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([a-z]+)\.js['"];\s*$/gm,
    (_, symbols, dep) => {
      if (!modules.has(dep))
        throw new Error("Unresolved or out-of-order dependency: " + dep);
      return "const {" + symbols + "} = mod_" + dep + ";";
    },
  );
  const result = [];
  code = code.replace(
    /^export\s+(?=(?:async\s+)?(?:function|class|const|let)\s+([A-Za-z_$][\w$]*))/gm,
    (_whole, symbol) => {
      result.push(symbol);
      return "";
    },
  );
  if (/^(?:import|export)\s/m.test(code))
    throw new Error("Unsupported module declaration in " + name);
  if (/<\/script/i.test(code))
    throw new Error("Unsafe HTML script delimiter in " + name);
  jsChunks.push(
    "const mod_" +
      name +
      " = (() => {\n" +
      code +
      "\nreturn {" +
      result.join(", ") +
      "};\n})();",
  );
  modules.add(name);
}
const js = '"use strict";\n' + jsChunks.join("\n");
const css = await fs.readFile(resolve(root, "src/style.css"), "utf8");
if (/<\/style/i.test(css)) throw new Error("Unsafe HTML style delimiter.");
const icon = await fs.readFile(resolve(root, "docs/mark.svg"));
const dataIcon = "data:image/svg+xml;base64," + icon.toString("base64");
const hash = (value) =>
  "'sha256-" +
  createHash("sha256").update(value, "utf8").digest("base64") +
  "'";
const policy = [
  "default-src 'none'",
  "script-src " + hash(js),
  "style-src " + hash(css),
  "img-src data:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");
let html = await fs.readFile(resolve(root, "index.html"), "utf8");
html = html
  .replace(
    /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")/,
    (_, a, b) => a + policy + b,
  )
  .replaceAll("./docs/mark.svg", dataIcon)
  .replace(
    /<link\s+rel="stylesheet"\s+href="\.\/src\/style\.css"\s*\/?>/,
    () => "<style>" + css + "</style>",
  )
  .replace(
    /<script\s+type="module"\s+src="\.\/src\/app\.js"\s*>\s*<\/script>/,
    () => "<script>" + js + "</script>",
  );
if (html.includes('src="./src/') || html.includes('href="./src/'))
  throw new Error("External runtime reference remains.");
const out = process.env.TILEFORGE_OUT
  ? resolve(process.env.TILEFORGE_OUT)
  : resolve(root, "dist/tileforge.html");
await fs.mkdir(dirname(out), {
  recursive: true,
});
await fs.writeFile(out, html);
console.log(
  "Portable TileForge written (" + Buffer.byteLength(html) + " bytes).",
);
