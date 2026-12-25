// Original editorial cover: the right-hand graphic is an actual rendering of
// the built-in tile data, not a screenshot or a simulated editor interface.
import fs from "node:fs/promises";
import { tilePixels } from "../src/tiles.js";
import { demoMap } from "../src/demo.js";
const map = demoMap(),
  tiles = [];
for (let id = 1; id <= 19; id++) {
  const p = tilePixels(id),
    runs = [];
  for (let y = 0; y < 16; y++) {
    let x = 0;
    while (x < 16) {
      const offset = (y * 16 + x) * 4,
        rgba = Array.from(p.subarray(offset, offset + 4));
      let end = x + 1;
      while (end < 16 && rgba.every((n, i) => n === p[(y * 16 + end) * 4 + i]))
        end++;
      if (rgba[3])
        runs.push(
          '<rect x="' +
            x +
            '" y="' +
            y +
            '" width="' +
            (end - x) +
            '" height="1" fill="#' +
            rgba
              .slice(0, 3)
              .map((n) => n.toString(16).padStart(2, "0"))
              .join("") +
            '"' +
            (rgba[3] < 255
              ? ' fill-opacity="' + (rgba[3] / 255).toFixed(3) + '"'
              : "") +
            "/>",
        );
      x = end;
    }
  }
  tiles.push('<g id="t' + id + '">' + runs.join("") + "</g>");
}
const terrain = [];
for (const layer of map.layers)
  for (let i = 0; i < layer.cells.length; i++) {
    const id = layer.cells[i];
    if (!id) continue;
    terrain.push(
      '<use href="#t' +
        id +
        '" x="' +
        (i % map.width) * 16 +
        '" y="' +
        Math.floor(i / map.width) * 16 +
        '"/>',
    );
  }
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="620" viewBox="0 0 1280 620">' +
  "<title>TileForge / Local pixel-art map workbench</title><desc>Original technical blue-gray title panel with the rendered Breakwater harbor map.</desc>" +
  '<defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#375262" opacity=".56"/></pattern>' +
  tiles.join("") +
  "</defs>" +
  '<path fill="#10171e" d="M0 0h1280v620H0z"/><path fill="#121d26" d="M602 0h678v620H602z"/><path fill="url(#grid)" d="M602 0h678v620H602z"/>' +
  '<path d="M37 35h1206v550H37z" fill="none" stroke="#394c5b"/><path d="M602 35v550" stroke="#394c5b"/><path d="M37 79h565" stroke="#394c5b"/>' +
  '<g font-family="monospace" font-size="16" letter-spacing="3" fill="#87a9bf"><text x="61" y="62">ONCILLA / FIELD TOOLS</text><text x="1230" y="62" text-anchor="end">01 / TILEMAP</text></g>' +
  '<g transform="translate(62 111)"><rect width="66" height="66" fill="#172731" stroke="#799fb6"/><path fill="#a8c9df" d="M9 9h20v20H9z"/><path fill="#62879b" d="M37 9h20v20H37zM9 37h20v20H9z"/><path fill="#c6b486" d="M37 37h20v20H37z"/></g>' +
  '<g font-family="system-ui, sans-serif"><text x="59" y="254" font-size="78" font-weight="760" letter-spacing="-4" fill="#eef2f4">Tile<tspan fill="#a8c9df">Forge</tspan></text><text x="64" y="297" font-size="27" fill="#a4b8c6">Local pixel-art map</text><text x="64" y="331" font-size="27" fill="#a4b8c6">workbench.</text></g>' +
  '<g font-family="monospace"><path d="M63 374h493M63 436h493M63 498h493" stroke="#344653"/><text x="64" y="402" font-size="15" fill="#92a8b7">01 / PIXEL TILESET</text><text x="555" y="404" font-size="25" text-anchor="end" fill="#c9dbeb">20 × 16px</text><text x="64" y="465" font-size="15" fill="#92a8b7">02 / COMPOSITION</text><text x="555" y="467" font-size="25" text-anchor="end" fill="#c9dbeb">2 layers</text><text x="64" y="527" font-size="15" fill="#92a8b7">03 / PORTABLE EXPORT</text><text x="555" y="529" font-size="25" fill="#c9dbeb" text-anchor="end">JSON / PNG</text></g>' +
  '<path d="M638 91h572v442H638z" fill="#0c141b" stroke="#728b9b"/><g transform="translate(646 101) scale(1.45)" shape-rendering="crispEdges">' +
  terrain.join("") +
  "</g>" +
  '<g font-family="monospace" fill="#9ab0bf" font-size="13" letter-spacing="1.5"><text x="640" y="553">BREAKWATER / ORIGINAL MAP</text><text x="1208" y="553" text-anchor="end">24 × 18</text></g>' +
  '<path d="M639 91v-10m572 10v-10M639 533v10m572-10v10" stroke="#b6d2e2" stroke-width="2"/>' +
  "</svg>";
await fs.writeFile(new URL("../docs/cover.svg", import.meta.url), svg);
console.log("Cover written:", Buffer.byteLength(svg), "bytes");
