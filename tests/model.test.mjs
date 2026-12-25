import test from "node:test";
import assert from "node:assert/strict";
import {
  TILE_SIZE,
  TILE_COUNT,
  TILESET,
  LIMITS,
  blankMap,
  validateMap,
  parseMap,
  serializeMap,
  normalizeName,
  validDimension,
  validTile,
  cloneMap,
  sameMap,
  inside,
  cellAt,
  paintCell,
  stroke,
  flood,
  resizeMap,
  croppedCount,
  filledCount,
  History,
} from "../src/model.js";
import {
  TILES,
  ATLAS_COLUMNS,
  ATLAS_ROWS,
  tilePixels,
  atlasPixels,
} from "../src/tiles.js";
import { demoMap } from "../src/demo.js";
import { translate } from "../src/copy.js";

test("empty, opaque, and maximum maps use two independent exact-length layers", () => {
  const map = blankMap(64, 64, "Max", 1);
  assert.equal(map.layers[0].cells.length, 4096);
  assert.equal(map.layers[1].cells.length, 4096);
  assert.equal(filledCount(map, 0), 4096);
  assert.equal(filledCount(map, 1), 0);
  assert.equal(map.tileSize, TILE_SIZE);
  assert.equal(map.tileset, TILESET);
  map.layers[0].cells[0] = 4;
  assert.equal(map.layers[1].cells[0], 0);
});
test("dimension boundaries and integer-only tile IDs", () => {
  for (const n of [4, 64, 16]) assert.ok(validDimension(n));
  for (const n of [0, 3, 65, 4.2, "4", NaN, Infinity, -5, null])
    assert.equal(validDimension(n), false);
  for (const n of [0, TILE_COUNT - 1]) assert.ok(validTile(n));
  for (const n of [TILE_COUNT, -1, 1.3, "1", NaN, null])
    assert.equal(validTile(n), false);
  assert.throws(() => blankMap(1, 8));
  assert.throws(() => blankMap(8, 8, "Map", 20));
});
test("safe Unicode names preserve printable text, reject empty, controls, bidi and overlength", () => {
  assert.equal(normalizeName("  Штиль <svg> 🌊  "), "Штиль <svg> 🌊");
  assert.equal(normalizeName("😀".repeat(64)).length, 128);
  for (const value of [
    "",
    "   ",
    "a\n",
    "a\0",
    "a\u202e",
    "a\u2067",
    "😀".repeat(65),
    42,
  ])
    assert.throws(() => normalizeName(value));
});
test("clone gives independent mutable cells and layers", () => {
  const a = demoMap(),
    b = cloneMap(a);
  assert.ok(sameMap(a, b));
  b.layers[1].cells[0] = 12;
  assert.equal(a.layers[1].cells[0], 0);
  assert.ok(!sameMap(a, b));
});
test("UTF-8 BOM, Unicode and visibility survive round-trip", () => {
  const map = blankMap(8, 5, "Карта 🐈");
  map.layers[1].visible = false;
  map.layers[1].cells[4] = 12;
  const next = parseMap("\ufeff" + serializeMap(map));
  assert.deepEqual(map, next);
  next.layers[1].cells[4] = 1;
  assert.equal(map.layers[1].cells[4], 12);
});
test("strict schema validation rejects unknown formats/version, invalid layer shape, extra fields", () => {
  const variants = [
    (m) => (m.format = "unknown"),
    (m) => (m.version = 2),
    (m) => (m.tileset = "custom"),
    (m) => (m.tileSize = 32),
    (m) => (m.width = "8"),
    (m) => (m.height = 10000),
    (m) => m.layers.reverse(),
    (m) => m.layers.pop(),
    (m) => (m.layers[0].visible = 1),
    (m) => (m.layers[1].cells = [0]),
    (m) => (m.layers[0].cells[0] = 20),
    (m) => (m.layers[0].cells[0] = -1),
    (m) => (m.layers[0].cells[0] = 1.1),
    (m) => (m.layers[0].cells[0] = "2"),
    (m) => (m.layers[0].cells[0] = null),
    (m) => (m.layers[0].cells[0] = [1]),
    (m) => (m.layers[0].cells[0] = {}),
    (m) => delete m.layers[0].cells[0],
    (m) => (m.layers[0].url = "https://invalid.example"),
    (m) => (m.extra = "<script>"),
  ];
  for (const mutate of variants) {
    const m = blankMap(8, 8);
    mutate(m);
    assert.throws(() => validateMap(m));
  }
  assert.throws(() => validateMap(null));
  assert.throws(() => validateMap([]));
});
test("malformed and oversized text rejected before use", () => {
  for (const input of [
    "",
    "{",
    "[]",
    "null",
    "1",
    "\ufeffx",
    "x".repeat(LIMITS.bytes + 1),
    "Я".repeat(Math.ceil(LIMITS.bytes / 2) + 1),
    null,
  ])
    assert.throws(() => parseMap(input));
  const map = blankMap(64, 64, "Max", 9);
  map.layers[1].cells.fill(19);
  const text = serializeMap(map);
  assert.ok(new TextEncoder().encode(text).length < LIMITS.bytes);
  assert.deepEqual(parseMap(text), map);
});
test("JSON __proto__ field is rejected without touching prototype", () => {
  const text = serializeMap(blankMap(4, 4)).replace(
    '"format": "tileforge",',
    '"format": "tileforge", "__proto__": {"polluted":true},',
  );
  assert.throws(() => parseMap(text));
  assert.equal({}.polluted, undefined);
});
test("coordinate guard rejects fractional, overflow, negative, and wrong layer", () => {
  const m = blankMap(4, 4);
  for (const [x, y] of [
    [-1, 0],
    [0, 4],
    [4, 0],
    [0, -1],
    [0.2, 0],
    [0, Infinity],
    ["0", 0],
  ]) {
    assert.equal(inside(m, x, y), false);
    assert.equal(paintCell(m, 0, x, y, 1), false);
  }
  assert.equal(cellAt(m, 2, 0, 0), 0);
  assert.equal(paintCell(m, 2, 0, 0, 1), false);
  assert.equal(paintCell(m, 0, 0, 0, 55), false);
});
test("paint cell updates only one chosen layer, zero erases and identical paint does nothing", () => {
  const m = blankMap(4, 4, "Map", 1);
  assert.equal(paintCell(m, 1, 1, 3, 12), true);
  assert.equal(cellAt(m, 0, 1, 3), 1);
  assert.equal(cellAt(m, 1, 1, 3), 12);
  assert.equal(paintCell(m, 1, 1, 3, 12), false);
  assert.equal(paintCell(m, 1, 1, 3, 0), true);
  assert.equal(cellAt(m, 0, 1, 3), 1);
});
test("stroke interpolates missed pointer events horizontal, diagonal and reverse", () => {
  const m = blankMap(12, 9);
  assert.equal(stroke(m, 0, 0, 0, 11, 0, 2), 12);
  for (let x = 0; x < 12; x++) assert.equal(cellAt(m, 0, x, 0), 2);
  assert.equal(stroke(m, 1, 10, 8, 2, 0, 12), 9);
  for (let i = 0; i < 9; i++) assert.equal(cellAt(m, 1, 10 - i, 8 - i), 12);
  assert.equal(stroke(m, 1, 2, 0, 10, 8, 12), 0);
  assert.equal(stroke(m, 0, -1, 0, 8, 0, 2), 0);
});
test("stroke handles shallow and steep slopes without holes", () => {
  for (const [x0, y0, x1, y1] of [
    [0, 0, 14, 5],
    [0, 0, 5, 14],
    [14, 2, 0, 14],
    [7, 14, 12, 0],
    [14, 0, 0, 14],
  ]) {
    const m = blankMap(16, 16);
    const changed = stroke(m, 0, x0, y0, x1, y1, 1);
    assert.equal(changed, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + 1);
    assert.equal(cellAt(m, 0, x0, y0), 1);
    assert.equal(cellAt(m, 0, x1, y1), 1);
  }
});
test("fill respects four-way boundaries and does not modify other layer", () => {
  const m = blankMap(6, 5);
  stroke(m, 0, 2, 0, 2, 4, 3);
  assert.equal(flood(m, 0, 0, 0, 1), 10);
  assert.equal(filledCount(m, 0), 15);
  assert.equal(cellAt(m, 0, 3, 2), 0);
  assert.equal(filledCount(m, 1), 0);
  assert.equal(cellAt(m, 0, 2, 2), 3);
  assert.equal(flood(m, 0, 0, 0, 1), 0);
  assert.equal(flood(m, 2, 0, 0, 1), 0);
});
test("fill never crosses diagonal-only neighbors", () => {
  const m = blankMap(4, 4, "Map", 2);
  paintCell(m, 0, 0, 0, 0);
  paintCell(m, 0, 1, 1, 0);
  assert.equal(flood(m, 0, 0, 0, 3), 1);
  assert.equal(cellAt(m, 0, 1, 1), 0);
});
test("iterative full-size fill is bounded and clears exact cells", () => {
  const m = blankMap(64, 64);
  assert.equal(flood(m, 1, 0, 0, 12), 4096);
  assert.equal(filledCount(m, 1), 4096);
  assert.equal(flood(m, 1, 63, 63, 0), 4096);
  assert.equal(filledCount(m, 1), 0);
});
test("resize copies overlapping region, restores empty expansion and keeps visibility", () => {
  const m = blankMap(5, 6, "Field", 2);
  paintCell(m, 1, 4, 5, 19);
  paintCell(m, 1, 1, 1, 12);
  m.layers[1].visible = false;
  const bigger = resizeMap(m, 8, 9);
  assert.equal(cellAt(bigger, 0, 4, 5), 2);
  assert.equal(cellAt(bigger, 1, 4, 5), 19);
  assert.equal(cellAt(bigger, 0, 5, 5), 0);
  assert.equal(bigger.layers[1].visible, false);
  const small = resizeMap(m, 4, 4);
  assert.equal(filledCount(small, 0), 16);
  assert.equal(filledCount(small, 1), 1);
  assert.equal(croppedCount(m, 4, 4), 15);
  assert.equal(croppedCount(m, 8, 9), 0);
  assert.equal(croppedCount(m, 5, 6), 0);
  assert.equal(m.layers[0].cells.length, 30);
});
test("history records an entire stroke as one undo and redo with snapshots", () => {
  const m = blankMap(8, 8);
  const before = cloneMap(m),
    history = new History();
  stroke(m, 0, 0, 0, 7, 7, 4);
  assert.ok(history.commit(before, m));
  assert.equal(history.size, 1);
  let current = history.undo(m);
  assert.deepEqual(current, before);
  assert.ok(history.canRedo);
  current = history.redo(current);
  assert.deepEqual(current, m);
  assert.ok(history.canUndo);
  current.layers[1].cells[0] = 12;
  assert.equal(m.layers[1].cells[0], 0);
});
test("history ignores no-op commits, clears redo after divergent action", () => {
  const history = new History(),
    a = blankMap(4, 4),
    b = cloneMap(a);
  assert.equal(history.commit(a, b), false);
  assert.equal(history.canUndo, false);
  b.layers[0].cells[0] = 3;
  history.commit(a, b);
  const undone = history.undo(b);
  const changed = cloneMap(undone);
  changed.name = "Changed";
  history.commit(undone, changed);
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(changed).name, a.name);
});
test("history cap 60, clear resets both stacks, empty undo returns current", () => {
  const history = new History();
  let m = blankMap(4, 4);
  assert.equal(history.undo(m), m);
  for (let i = 0; i < 90; i++) {
    const before = cloneMap(m);
    m.layers[0].cells[0] = (i % 19) + 1;
    history.commit(before, m);
  }
  assert.equal(history.size, LIMITS.history);
  for (let i = 0; i < 60; i++) m = history.undo(m);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  history.clear();
  assert.equal(history.canRedo, false);
});
test("history stores visibility and dimensions", () => {
  const history = new History(),
    a = blankMap(8, 8);
  const b = resizeMap(a, 4, 4);
  b.layers[0].visible = false;
  history.commit(a, b);
  assert.equal(history.undo(b).width, 8);
  assert.ok(
    history
      .redo(a)
      .layers.every((layer, i) => layer.visible === b.layers[i].visible),
  );
});
test("original tiles deterministic, distinct, fully bounded and correctly transparent", () => {
  assert.equal(TILES.length, TILE_COUNT);
  const unique = new Set();
  for (let i = 0; i < TILE_COUNT; i++) {
    const a = tilePixels(i),
      b = tilePixels(i);
    assert.equal(a.length, 16 * 16 * 4);
    assert.deepEqual(a, b);
    unique.add(Buffer.from(a).toString("base64"));
    const alpha = a.filter((_, index) => index % 4 === 3);
    if (i === 0) assert.ok(alpha.every((n) => n === 0));
    else if (i <= 9) assert.ok(alpha.every((n) => n === 255));
    else {
      assert.ok(alpha.some((n) => n === 0));
      assert.ok(alpha.some((n) => n === 255));
    }
  }
  assert.equal(unique.size, TILE_COUNT);
  assert.throws(() => tilePixels(999));
});
test("atlas uses row-major tile IDs and copies each exact RGBA tile", () => {
  const atlas = atlasPixels();
  assert.equal(atlas.width, ATLAS_COLUMNS * 16);
  assert.equal(atlas.height, ATLAS_ROWS * 16);
  for (let id = 0; id < TILE_COUNT; id++) {
    const tile = tilePixels(id),
      x = (id % ATLAS_COLUMNS) * 16,
      y = Math.floor(id / ATLAS_COLUMNS) * 16;
    for (let row = 0; row < 16; row++) {
      const index = ((y + row) * atlas.width + x) * 4;
      assert.deepEqual(
        atlas.data.subarray(index, index + 64),
        tile.subarray(row * 64, (row + 1) * 64),
      );
    }
  }
});
test("example is deterministic, valid, bilingual and has coherent full terrain", () => {
  const a = demoMap(),
    b = demoMap("ru");
  assert.equal(a.name, "Breakwater");
  assert.equal(b.name, "Волнорез");
  assert.deepEqual(a, validateMap(a));
  assert.deepEqual(a.layers, b.layers);
  assert.deepEqual(a, demoMap());
  assert.equal(filledCount(a, 0), 24 * 18);
  assert.ok(filledCount(a, 1) > 30);
  assert.ok(a.layers[0].cells.includes(8));
  assert.ok(a.layers[1].cells.includes(19));
});
test("main localization strings and interpolated confirmations are present", () => {
  for (const key of [
    "Tools",
    "Open JSON",
    "Hidden layer",
    "Details",
    "Game-ready atlas",
    "Back to map",
    "Brush",
    "Export map",
    "Download atlas",
    "Map resized.",
    "This resize will remove {n} nonempty layer cells. Continue?",
  ]) {
    assert.notEqual(translate("ru", key, { n: 5 }), key);
    assert.equal(translate("en", key, { n: 5 }), key.replace("{n}", "5"));
  }
  assert.ok(
    translate(
      "ru",
      "This resize will remove {n} nonempty layer cells. Continue?",
      { n: 5 },
    ).includes("5"),
  );
});
