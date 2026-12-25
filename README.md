![TileForge — Oncilla Digital Archive, illustrative cover](docs/brand/cover.jpg)

<div align="center">

**[Open the app online →](https://oncillaa.github.io/apps/tileforge/)** · [Downloads](https://github.com/Oncillaa/tileforge/releases) · [All 15 portable tools](https://github.com/Oncillaa/oncilla-offline-studio/releases/tag/v1.1.0)


# TileForge

**Build small 2D worlds. Keep every pixel yours.**

[Русский README](README.ru.md) · [Examples](examples/) · [MIT License](LICENSE)

</div>

TileForge is a dependency-free browser editor for sketches of 2D game levels, tiny environments and tilemap prototypes. Paint terrain and details on independent layers, inspect the result at different scales, and keep an editable map or export game-sized PNG images. It does not need an account, API key, game engine or remote server to process a map.

![TileForge running in desktop Chromium](docs/desktop.png)

## Features

| Workbench | Files and output |
|:--|:--|
| Paint, erase, four-neighbor fill and layer-specific eyedropper | Validated editable TileForge JSON v1 |
| Two fixed compositing layers, individual visibility and tile counts | Flattened transparent PNG of the visible layers |
| 20 original, deterministic 16 × 16 px tiles, including empty | 80 × 64 px tileset atlas, 5 columns × 4 rows |
| Resize a 4–64 × 4–64 tile map, anchored at top-left | Download and re-open your map without a service |
| Grid, cursor, zoom, Fit and mouse/touch navigation | Standalone offline HTML build |
| Keyboard controls, 60-action undo/redo, Russian and English | No upload, telemetry, database or API dependency |

## Start

Requires **Node.js 20+** only for the local server and tests. The browser app has no package dependencies.

```bash
npm start
```

Open the URL printed by the server (defaults to `http://127.0.0.1:4197/`). It binds to loopback and serves an explicit list of static files. An HTTP static host can serve the same relative assets under a repository subpath; the app is not tied to the domain root.

For an offline, single-file copy:

```bash
npm run portable
```

Open `dist/tileforge.html` in Chromium or another modern desktop browser. This generated artifact bundles the original code, style and icon together with a hash-based content security policy. No package install is required. The hosted version needs its static files on first load; it does not register a service worker or install itself as a PWA.

## First map

1. Open the built-in **Breakwater** example or create a blank map.
2. Select the lower **Terrain** layer or upper **Details** layer. The active layer is shown above the board. Hidden layers are not editable until they are shown.
3. Pick one of the original tiles by its icon/ID. Drag to paint with Brush. Eraser clears a tile only on the active layer; Fill changes its contiguous four-neighbor region; Sample picks a tile from that layer.
4. Use **Navigate** to pan with a mouse or scroll with touch when zoomed, and **Fit** to see the whole board. Grid and cursor are editor guides; they are never exported.
5. Export **JSON** to keep your work. Reopen that file later. PNG is not an editable project.
6. Download the **atlas PNG** with the whole original pixel-art tileset. The same row-major tile IDs are in the map JSON.

Resizing keeps the top-left overlap. Expanded cells are transparent. A crop that removes nonempty tiles asks for confirmation, and Undo can restore the cropped map.

<div align="center">

<img src="docs/mobile.png" alt="Russian-language TileForge in a 390px mobile Chromium viewport, including the map, layers and tileset" width="330">

</div>

### Keyboard

| Key | Action |
|:--|:--|
| B / E / F / I / H | Brush / Eraser / Fill / Sample / Navigate |
| Arrow keys (focused board) | Move the tile cursor; pan in Navigate |
| Space (focused board) | Apply the current tool at the cursor |
| Ctrl/Cmd + Z | Undo |
| Ctrl/Cmd + Shift + Z or Ctrl/Cmd + Y | Redo |
| Escape | Cancel an active pointer stroke or close a dialog |

A single brush or eraser drag counts as one undoable action, even when it crosses many tiles. Canceled pointer gestures restore the pre-stroke state. Native touch scrolling is available in Navigate mode. The narrow layout offers direct jumps between the canvas and the palette.

## Original Field v1 tileset

The art is drawn from deterministic pixel-coordinate code in [src/tiles.js](src/tiles.js), not fetched or generated from existing game assets. It is included under the repository's MIT terms.

| Atlas | Example exported image |
|:--|:--|
| ![Field v1 atlas](docs/field-atlas.png) | ![Breakwater flattened PNG](examples/breakwater.png) |
| 80 × 64 px; 16 px cells | 384 × 288 px; all visible layers |

The example editable file is [examples/breakwater.tileforge.json](examples/breakwater.tileforge.json).

### JSON format

The native document has this shape (cell arrays abbreviated; actual arrays contain exactly `width × height` IDs each):

```json
{
  "format": "tileforge",
  "version": 1,
  "name": "Breakwater",
  "tileset": "tileforge-field-v1",
  "tileSize": 16,
  "width": 24,
  "height": 18,
  "layers": [
    { "id": "terrain", "visible": true, "cells": ["..."] },
    { "id": "details", "visible": true, "cells": ["..."] }
  ]
}
```

Each cell ID is an integer 0–19. The ID at board position `(x,y)` is `cells[y * width + x]`, with origin at the top-left. For an atlas lookup, source coordinates are `(id % 5) * 16` and `floor(id / 5) * 16`. Tile 0 is transparent. Render the terrain layer first, then details, skipping hidden layers. PNG export uses native 16 px per tile with transparency. Engine-specific importers are not included or tested; these are portable raw graphics and a documented simple map format, not a Unity/Godot/Tiled project.

## Privacy and limitations

- TileForge has no runtime remote dependencies, analytics, upload API, login, telemetry, autosave, or local-storage project history. The browser holds the active project and up to 60 undo actions in memory only. Export JSON before closing.
- Import uses only files you select. It rejects non-TileForge v1 data, unknown keys/tilesets/layers, invalid tile IDs/dimensions, and files over 256 KiB. A failed import keeps the active project. Names are rendered as text and cannot add HTML.
- Maps are 4–64 tiles on each axis (up to 1,024 × 1,024 output pixels), two fixed layers, 20 built-in tiles. Custom sprite imports, procedural terrain generation, collision maps, arbitrary layer counts, multiplayer sync and game-runtime logic are intentionally outside v1.
- The standalone HTML needs no HTTP connection. The project is local, **not encrypted**; its exported files are ordinary JSON/PNG.
- No physical Android/iOS device or third-party game engine was tested. The desktop and touch results below are browser validation.

## Tests

```bash
npm test
npm run portable
```

The dependency-free Node suite covers strict bounded JSON, Unicode and unsafe-name handling, layer isolation, stroke interpolation, flood-fill boundaries/max-size maps, resize/undo snapshots, atlas layout and deterministic raster data.

Optional real Chromium QA, using Python Playwright, Pillow and an installed Chromium:

```bash
TILEFORGE_CHROMIUM=/path/to/chromium python3 tests/browser_smoke.py
```

On Windows or when Playwright manages Chromium itself, set the executable path in your environment as needed. The test starts only a local HTTP server on an ephemeral port under `/apps/tileforge/`. It verifies input/undo/layers, exported PNG pixel composition and transparency, actual JSON import/export, zoom/pan, real touch/cancel, responsive 320/390 px layouts, and the standalone build with network disabled. Generated screenshots are written only with `TILEFORGE_SCREENSHOTS=1`. CI runs the Node suite and builds the standalone artifact using pinned official Actions, with read-only repository permissions.

## Source layout

- `src/model.js` — bounded map format, brush/fill/resize and history
- `src/tiles.js` — original pixels and atlas
- `src/demo.js` — synthetic Breakwater example
- `src/app.js` — local editor and file handling
- `src/copy.js` — English/Russian UI; `src/style.css` — responsive layout
- `tools/build-portable.mjs` — zero-dependency standalone build
- `tests/` — Node and browser acceptance tests

MIT © 2026 Oncilla.
