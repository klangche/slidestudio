# SlideStudio

[![Latest release](https://img.shields.io/github/v/release/klangche/slidestudio?sort=semver&display_name=tag&label=release&color=2ea44f)](https://github.com/klangche/slidestudio/releases/latest)
[![Release build](https://img.shields.io/github/actions/workflow/status/klangche/slidestudio/desktop.yml?branch=main&event=workflow_dispatch&label=release%20build&logo=githubactions&logoColor=white)](https://github.com/klangche/slidestudio/actions/workflows/desktop.yml)
[![Downloads](https://img.shields.io/github/downloads/klangche/slidestudio/total?label=downloads)](https://github.com/klangche/slidestudio/releases)
<br>
[![Platforms](https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20macOS-lightgrey)](#platforms)
[![Stack](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E?logo=javascript&logoColor=black)](#architecture-overview)
[![Last commit](https://img.shields.io/github/last-commit/klangche/slidestudio/main?label=last%20commit)](https://github.com/klangche/slidestudio/commits/main)
[![License](https://img.shields.io/github/license/klangche/slidestudio?color=blue)](LICENSE)

[Download](https://github.com/klangche/slidestudio/releases/latest) ·
[Report an issue](https://github.com/klangche/slidestudio/issues/new/choose)

A jacked-up social-media slide carousel editor. Build 1080 × 1920 story-sized slides
(1–20 of them), place and edit images and rich text, snap everything into alignment,
then export each slide in the SoMe formats that matter: **9:16 Stories, 4:5 Post,
1:1 Square, 3:4 Post and 1.91:1 Wide**.

The whole app is **vanilla JavaScript ES modules** — no build step, no framework, no
dependencies. It runs as a static site (PWA via a service worker). You can run it by
opening `index.html`, but some features (Service Worker, PWA install) need a local
HTTP server — see [Running](#running).

## Features

- 1–20 slides of 1080 × 1920 on one canvas, added and removed one at a time.
- Images: upload, move, scale, rotate, flip, crop and lock.
- Rich text layers with web fonts, edited in place.
- Snapping to canvas edges, slide borders and other layers, with guide overlays.
- Undo / redo (header buttons, Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z or Ctrl+Y), including
  uploaded images, zoom and pan, background color.
- ZIP export of every slide as 9:16, 4:5, 1:1, 3:4 and 1.91:1, plus the full
  canvas.
- Each guide pair can be dragged up or down by its label (double-click centres
  it). The export crops where the guides sit.
- Autosave in the browser, so a reload keeps the work (Restore Defaults clears it)
- JSON backups (uploaded images included) and templates (a JSON file without
  uploaded images).
- Works offline and installs as a PWA.

## Download

Get the desktop app from the [latest release](https://github.com/klangche/slidestudio/releases/latest):

| System                          | File                                |
| ------------------------------- | ----------------------------------- |
| Windows (64-bit)                | `slidestudio-<version>-windows.msi` |
| macOS (Apple silicon and Intel) | `slidestudio-<version>-macos.dmg`   |

The installers are unsigned, so your computer warns you the first time. Follow
[READ_ME_FIRST.txt](desktop/READ_ME_FIRST.txt), which is also in the release.

The app files and the Google Fonts are inside the installer, so it works
offline. BlowBrush, Graffonti, Trashhand, Urban Jungle and Streetwear are not
included.

## Install the web app

Nothing to build. Clone the repository and serve it over HTTP (see
[Running](#running)); Python 3 is the only requirement for the local server.
To install it as an app, open it in the browser and use the browser's install
option.

## Desktop app development

The code is in `desktop/`. To run it from a clone: `npm install` and then
`npm start`, both inside `desktop/`. To release, run the "Desktop app" workflow
on `main` from the Actions tab and type the version.

## Platforms

Modern desktop browsers, installable as a PWA, and the desktop app for macOS and
Windows. Web fonts load from Google Fonts and cdnfonts.

---

## Table of contents

- [Features](#features)
- [Download](#download)
- [Install the web app](#install-the-web-app)
- [Platforms](#platforms)
- [Quick start](#running)
- [Architecture overview](#architecture-overview)
- [Module reference](#module-reference)
- [Global state (js/state.js)](#global-state)
- [The two image rendering paths](#the-two-image-rendering-paths)
- [Snapping engine (js/guidance.js)](#snapping-engine)
- [Image transform model (js/image-transform.js)](#image-transform-model)
- [History / undo / redo (js/history.js)](#history)
- [Zoom model (js/zoom.js)](#zoom-model)
- [Text editor (js/text-editor2.js)](#text-editor)
- [Export, backup and templates (js/export.js)](#export)
- [Guidance overlays](#guidance-overlays)
- [Global bridge inventory](#global-bridge-inventory)
- [Key DOM ids](#key-dom-ids)
- [Key CSS classes](#key-css-classes)
- [Conventions & gotchas](#conventions--gotchas)
- [License](#license)

---

## Running

### Download and double-click

[slidestudio-server.zip](https://klangche.github.io/slidestudio/slidestudio-server.zip):
unzip it anywhere and double-click the start file for macOS or Windows. Nothing
to install; see `READ_ME_FIRST.txt` in the zip.

### Development

Requires Python only for the local server (serves `/sw.js` at the root so the
Service Worker can register):

```powershell
powershell -File dev-server.ps1            # serves on http://localhost:8000
powershell -File dev-server.ps1 -Port 8080 # pick another port if 8000 is busy
```

Without PowerShell, run the server directly:

```sh
python dev-server.py --port 8000           # serves on http://localhost:8000
```

Every merge into `main` publishes the web app to GitHub Pages
(`.github/workflows/pages.yml`; in Settings > Pages the source must be "GitHub
Actions"). It works fully offline
once the service worker (`sw.js`) has cached the assets (`manifest.json` + `icons/`
make it installable).

---

## Architecture overview

Boot sequence:

1. `index.html` loads `<script type="module" src="js/main.js">`, then
   `js/pwa-install.js` (service worker registration, Install App button).
2. `js/main.js` imports every module in dependency order (state first, selfcheck
   last). Import order matters because most modules rely on `window.*` bridges set
   up by earlier modules — `selfcheck.js` verifies them all at the end.
3. `js/designer.js` (on `DOMContentLoaded`) runs `initializeDesignerWorkspace()`:
   - hides the placeholder, shows `#ss-canvasContainer`,
   - creates `#ss-canvasScroll` (the scroll-sized wrapper) and
     `#ss-designer-canvas` (the 1080 × 1920 surface),
   - initializes zoom, sections, color picker, uploads, transparency slider,
     magnet button, keyboard movement, global click handling and free-move,
   - enables SoMe Guides by default and calls `saveState()`.
4. `js/image-transform.js` lazily creates the `<canvas id="ss-image-canvas">`
   (z-index 100) inside the designer canvas and manages images drawn on it.
5. `js/slidestudio.js` wires the chrome: project name, theme toggle, menu, about
   popup, collapsible sidebar sections, export button.

Everything communicates through **`window.*` bridges** (set via
`window.foo = foo`). No imports are circular; modules import what they need, and
cross-cutting hooks (e.g. "save state after change", "snap while dragging") are
called through `window` so they never throw if a module is missing.

### Layering inside `#ss-designer-canvas`

| z-index  | Layer                                                                    |
| -------- | ------------------------------------------------------------------------ |
| `1`      | the designer canvas itself                                               |
| `100`    | `#ss-image-canvas` (canvas-drawn images, handles)                        |
| `200+`   | DOM layers: `.ss-image-element`, `.ss-text-element` (text starts at 200) |
| `100000` | `#ss-guidance-overlay` (separators, center lines, SoMe guides, labels)   |
| `100001` | guide lines / separators, `100002` their labels                          |
| `1001+`  | resize/rotation handles on selected elements                             |

The whole designer canvas is scaled with `transform: scale(...)` by the zoom
module, and `#ss-canvasScroll` is resized to the _scaled_ size so scrolling always
matches the visible edges.

---

## Module reference

### `js/main.js`

Entry point. Imports all modules in order. Contains no logic.

### `js/state.js`

Declares and exports the six shared state objects (see
[Global state](#global-state)) and mirrors each onto `window`.

### `js/designer.js`

Workspace bootstrap. Creates the canvas DOM, wires tool/sidebar buttons, calls the
initializer functions of every feature module. Exposes the app entry points on
`window.Designer` (e.g. `Designer.exportCanvasZip`, `Designer.getCanvasState()`).

### `js/slidestudio.js`

Header/sidebar chrome: project name editing (max 50 chars), clear button,
light/dark theme toggle (persisted to `localStorage['ss-theme']`, auto-detects
system theme on first load), menu (show/hide sidebar), about popup, collapsible
sections, the **Export pages** button which calls
`Designer.exportCanvasZip(name + '.zip')`, the **Backup** button
(`Designer.downloadBackup(name + '_backup.json')`), **Load Backup / Template**
(`Designer.openLoadBackupDialog()`), and **Restore Defaults** (clears
`localStorage`/`sessionStorage` and the autosaved project after a confirm, then
reloads).

### `js/zoom.js`

Zoom slider, wheel and pinch gestures; applies `transform: scale()` to
`#ss-designer-canvas`. See [Zoom model](#zoom-model).

### `js/guidance.js`

SoMe guide overlays, slide separators, center lines and the magnet snapping
engine. See [Snapping engine](#snapping-engine).

### `js/sections.js`

Add/remove slides: `addSection()`/`removeSection()` grow/shrink
`canvasState.width` by 1080 and call `SSImageTransform.setCanvasSteps(...)` so the
image canvas matches. Also: `updateSectionCount`, `updateResolutionDisplay`,
`updateButtonStates` (progressively fading the + button), and
`initializeMagnetButton` (magnet on by default, toggles `magnetState.active`).

### `js/selection.js`

DOM-layer selection and dragging:

- `makeElementDraggable(el)` — pointer drag with magnet snapping
  (`snapElementAt`), `snapReset()` on pointerdown and on drag end, updates
  `layer.position` and `saveState()`.
- `makeElementSelectable(el)` — click selects, shows handles.
- `selectLayer`, `updateImageToolUIForSelection`, `toggleMultiSelectMode`,
  `groupElements`, `ungroupLayer`, `toggleGroupSelected` (multi-select/groups),
- Free-move canvas panning: `enableFreeMove`, `disableFreeMove`,
  `toggleFreeMove`, `initializeFreeMoveShortcuts` (uses `freeMoveState`).
- `initializeGlobalClickHandler`, `deselectAllLayers`, `clearMultiSelectMode`,
  `updateLayerOrderButtons`.

### `js/history.js`

`saveState()`, `undo()`, `redo()`, `restoreState()`, `updateUndoRedoButtons()`
plus layer restore helpers. See [History](#history).

### `js/layers.js`

DOM-layer operations wired to the sidebar tool buttons:

- `deleteSelectedLayer`, `duplicateSelectedImageLayer`,
  `flipSelectedImageHorizontal/Vertical`, `replaceSelectedImage`,
  `toggleLockSelectedImage` (toggles `.ss-locked` + `layer.locked` +
  `saveState()`), `toggleDropShadowSelectedImage`, `toggleGrayscaleSelectedImage`.
- Z-order: `moveLayerToTop/Up/Down/Bottom`.
- `updateImageToolButtons` (enables/disables buttons based on selection),
  `updateCanvasColor` (slide background color, used by `background-color.js`),
  `initializeUploadFunctionality` (Upload Images → `importImageToCanvas`),
  `initializeTransparencySlider` (guides overlay opacity).

### `js/keyboard.js`

Arrow-key nudge (1 px, hold-to-repeat with acceleration state), clamps to canvas
bounds, applies magnet snapping per step, `saveState()` after each move. Also the
undo/redo shortcuts, ignored while typing or with the text editor open.

### `js/export.js`

Full-canvas rendering, rich-text parsing for export, ZIP export, JSON backup and
template files. See [Export](#export).

### `js/image-transform.js`

The mathematically-correct canvas image system (IIFE exposing `window.SSImageTransform`,
`window.SSImage`, `window.ImageTransform`). See
[Image transform model](#image-transform-model).

### `js/text-editor2.js`

Modal text editor (`#ss-text2Popup`) with a live preview. Wires the
**Add Text** sidebar button and double-click on a text box. Exposes
`window.SSTextEditor2`; applying creates or updates a `.ss-text2-element` and
registers it with `text2-transform.js`. See [Text editor](#text-editor).

### `js/text2-transform.js`

Rotate/crop/resize handles for text boxes (corner scale, edge crop, rotation,
outline in `#ss-text2-handles`). Independent of `image-transform.js`. Exposes
`window.SSText2Transform`.

### `js/color-utils.js`

Pure color math and canvas palette sampling (`normalizeHex`, `hexToRgb`,
`complementOf`, `sampleCanvasColors`, ...), imported by `text-editor2.js` and
`background-color.js`. No `window` bridge.

### `js/background-color.js`

Slide background color panel in the Slide Management section (`#ss-bgColorPanel`):
canvas palette with complements, Spectrum/Grid/Sliders, hex input
(`#ss-bgColorHex`) and eyedropper. Applies colors through
`updateCanvasColor`. Exposes `window.refreshBackgroundPalette`.

### `js/ui-helpers.js`

Shared DOM helpers (formerly missing, now the source of truth):
`createResizeHandles`, `getResizeHandlesForElement`, `setupRotationHandler`
(persists rotation to the layer + `saveState()`), `adjustTextElementSize`,
`setupTextResizeHandlers` (corner resize scales the font proportionally so text
behaves like an image), and `addTextElement` (fallback direct text creation).
Also exposes `window.SSText.setupTextResizeHandlers`.

### `js/pwa-install.js`

Registers the service worker (`/sw.js`) on `load` and adds the floating
"Install App" button (`.ss-install-button`), shown on `beforeinstallprompt`.
Loaded by `index.html`, not imported by `main.js`.

### `js/selfcheck.js`

On `DOMContentLoaded` verifies every `window.*` bridge in `REQUIRED_BRIDGES`
exists and logs `[selfcheck] All module bridges present.` or a list of missing
ones. Open DevTools console — a missing-bridge list there is the first thing to
check after a refactor.

---

## Global state

All defined in `js/state.js`, exported and mirrored to `window`.

```js
layerState = {
  layers: [],            // [{ id, element, type: 'image'|'text', zIndex,
                         //    position:{left,top}, size, rotation, visible,
                         //    disabled, ...type-specific }]
  selectedLayer: null,   // DOM element reference
  nextZIndex: 10,        // DOM layers start here; text editor bumps to 200
  maxLayers: 1000
}

canvasState = {
  width: 1080, height: 1920, // width grows by 1080 per section
  sections: 1, minSections: 1, maxSections: 20
}

guidanceState = {
  active: false,               // SoMe guides shown & snap targets enabled
  guidelines: { square: {1080x1080 1:1}, portrait: {1080x1350 4:5}, stories: {1080x1920 9:16} }
}

magnetState = { active: true } // master switch for snapping

historyState = { undoStack: [], redoStack: [], maxHistory: 1000 }

freeMoveState = { active, isMoving, startX, startY, startScrollLeft, startScrollTop }
```

---

## The two image rendering paths

There are **two independent ways an image can appear on the canvas**. New edits
(the canvas path) and restored history/backup (the DOM path) must stay in sync —
several `window` bridges exist purely to reconcile them.

### 1. Canvas path (primary, used by "Upload Images")

`js/layers.js` → `window.importImageToCanvas(file)` →
`loadImageFromFile()` in `js/image-transform.js`:

- Creates an entry in `state.images` (the bitmap is an `Image`/`ImageBitmap`).
- Positions it at the center of the **rightmost slide**.
- Everything renders onto `<canvas id="ss-image-canvas">` (z-index 100) by
  `draw()`.

### 2. DOM path (used by undo/redo restore and backups)

`js/history.js` `restoreState()` → `restoreImageLayer()`:

- Creates `<div class="ss-image-element">` with an inner `<img>` (object-fit:
  cover) plus resize/rotation handles.
- `SSImage.setupImageResizeHandlers(el)` (via `setupImageResizeHandlers`)
  **adapts** the DOM element into a canvas image too (`createImageFromLayer`),
  hiding the DOM `<img>` and drawing the element's bitmap on the canvas instead.
- `SSImage.applyImageEffectsToElement` re-applies crop/visibleRect from
  `layer.cropData`.

### Text layers (DOM only)

`.ss-text-element.ss-text2-element` divs, added by `text-editor2.js` (or
`.ss-text-element` by `ui-helpers.js` `addTextElement()`). Text2 boxes get
handles from `text2-transform.js`. Restored by `history.js` `restoreTextLayer()`,
which rebuilds text2 boxes with `SSTextEditor2.renderContentToElement`.

---

## Snapping engine

`js/guidance.js`. Snaps an element's axis-aligned bounding box (AABB) to:

- **canvas edges and slide separators** — always active,
- **SoMe guide lines** (centers, top/bottom of 1:1, 4:5, 3:4 and 1.91:1) — only
  while `guidanceState.active`,
- **every other object's sides, corners and centers** — DOM layers via
  `getCanvasSpaceRect` plus canvas images via
  `SSImageTransform.getSnapRegions()`.

### Constants and glue

```js
const SNAP_THRESHOLD = 8; // px (canvas space) to begin snapping
const SNAP_RELEASE_THRESHOLD = 12; // 1.5x — must drift beyond this to un-glue
const magnetSession = { x: null, y: null }; // which line+anchor each axis is glued to
```

Once an axis snaps, it **stays glued to that exact line** until it is dragged more
than the release threshold away, which stops the box from flickering between
rival anchors/lines. The session is cleared with `snapReset()` at the start/end of
every drag gesture (selection, image-transform, keyboard) and per keyboard step.

### Key functions

| Function                                     | Purpose                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `computeRotatedAABB(x,y,w,h,rotation)`       | AABB of a rotated box (radians).                                           |
| `getCanvasSpaceRect(el)`                     | AABB of a DOM element in canvas coords (undoes zoom).                      |
| `collectOtherBoxes(excludeEl, excludeImgId)` | All other objects' AABBs.                                                  |
| `collectSnapLines(excludeEl, excludeImgId)`  | All vertical/horizontal target lines.                                      |
| `findXSnap / findYSnap`                      | Best anchor (left/center/right, top/center/bottom) match within threshold. |
| `snapAABB(aabb, excludeEl, excludeImgId)`    | The engine core; returns adjusted AABB.                                    |
| `snapToGuidelines(x,y,w,h,rotation)`         | Legacy wrapper (resets session, returns adjusted origin).                  |
| `snapElementAt(x,y,el)`                      | Snap a DOM element targeting position (x, y).                              |

Bridges: `window.snapBox = snapAABB`, `window.snapElementAt`,
`window.snapToGuidelines`, `window.snapReset`. The module also exports
`snapBox`/`snapElementAt`/`snapReset` for direct `import` use (image-transform and
keyboard import them; selection calls through `window`).

---

## Image transform model

Each entry in `state.images` (see `js/image-transform.js`):

```js
{
  id,                                  // incrementing state.nextImageId
  position: { x, y },                  // world (canvas) coords of the top-left
  scale,                               // uniform scale applied to the bitmap
  rotation,                            // radians
  originalWidth, originalHeight,       // bitmap dimensions
  bitmap,                              // Image / ImageBitmap
  visibleRect: { x, y, width, height },// crop region in *bitmap* coordinates
  domId,                               // link to a DOM layer when adapted
  flipX, flipY,                        // flips (mirror around visibleRect center)
  locked, visible, shadow, grayscale
}
```

Coordinate math is exact, not CSS-approximated:

```js
localToWorld(img, pLocal); // position + rotate(rotation) + scale(scale)
worldToLocal(img, pWorld); // inverse
```

- `draw()` sets a **clip path to the four visibleRect corners** (world space),
  then `translate(img.position)` → `rotate(img.rotation)` → `scale(img.scale)` and
  draws only `vr` of the bitmap. Flips mirror around the visible region itself
  (`translate(cx,cy); scale(-1,1); translate(-cx,-cy)`) so a flipped image keeps
  its crop and never reveals hidden pixels.
- Handles (`computeHandles`) are 4 corners (scale) + 4 edges (crop) + 1 rotate
  handle; all coordinates in local bitmap space, projected to world for DOM
  handle elements. Handles are hidden when the image is locked.
- Locked images draw a red ring inside their visibleRect **only while selected**:
  thickness `10.5 / (img.scale * zoom)` so it is always **10.5 px on screen**
  (`rgba(231,76,60,.85)`). DOM images get the same ring from CSS (see
  [Key CSS classes](#key-css-classes)).
- Interactions: `handlePointerDown/Move/Up` for scaling (corner-anchored,
  keeps aspect via MIN_SIZE 20), edge handles for cropping
  (`visibleRect` clamped to bitmap bounds), drag-to-move with
  `snapBox` on the image AABB, rotate about the image center. `interaction`
  object stores the gesture start snapshot.
- `prepareSnapshot()` temporarily deselects so external snapshots (export) capture
  clean artwork, returning a restore function.

### Bridge APIs

- `window.SSImageTransform` — `getHistoryState, setHistoryState, setCanvasSteps,
draw, computeHandles,
flipHorizontal, flipVertical, duplicateImage, deleteImage, toggleLock,
toggleShadow, toggleGrayscale, replaceImage, hasSelectedImage,
getSelectedImage, prepareSnapshot, getSnapRegions`.
- `window.SSImage` — DOM adapter: `setupImageResizeHandlers,
applyImageEffectsToElement, getImageForElement, updateLayerVisibleRect,
resetCrop, updateHandlePositions`.
- `window.ImageTransform` — `getState, getSnapRegions, importFromElement`.
- `window.importImageToCanvas(file)` queues to `window._pendingUploads` if the
  module hasn't loaded yet.

---

## History

`js/history.js`. `saveState()` deep-copies `canvasState` plus every layer in
`layerState.layers`:

- **images**: `id, type, zIndex, position, rotation, visible, disabled, size,
src, naturalSize, aspectRatio, transform, cropData, imageData` (data URL of the
  `<img>` so it can be restored),
- **text**: `id, type, zIndex, position, rotation, visible, disabled,
textContent, fontSize, transform, style{fontFamily,fontSize,color,fontWeight,
fontStyle,textDecoration,textAlign,backgroundColor}, size`.

It only pushes a new snapshot if the JSON serialization actually changed (dedup),
and caps `historyState.maxHistory` (1000). `undo()`/`redo()` pop/push stacks and
call `restoreState()`, which resets `canvasState`, clears all DOM layers except
`#ss-guidance-overlay`, rebuilds every layer with `restoreImageLayer` /
`restoreTextLayer`, re-runs `setInitialZoom()` and refreshes the guidance overlay.

Uploaded images are part of each snapshot (`SSImageTransform.getHistoryState()`,
bitmaps kept by reference), and `image-transform.js` calls `saveState()` once per
finished action. Backups carry images in their own format; templates carry none.

---

## Zoom model

`js/zoom.js`. The designer canvas keeps its layout size (1080 × N×1080); zoom is a
CSS `transform: scale(s)` on `#ss-designer-canvas`, origin top-left, applied in
`updateCanvasTransform(s)`. That function **also sets the CSS custom property
`--ss-zoom` on the canvas**, which the locked-ring CSS uses to counter-scale.

- Slider maps the range **0.05 … 0.5**; wheel/pinch can reach **1.0**.
- `applyScale(scale, anchorX)` keeps the point under the pointer fixed
  horizontally and the canvas vertically centered; the scroll wrapper
  (`#ss-canvasScroll`) is resized to `width*scale × height*scale` so scrolling
  matches the visible canvas.
- `setInitialZoom()` fits the canvas into the container (clamped to the slider
  range); "fit all" button calls it, as does window resize.
- `setZoomLevel(z, mouseX, mouseY)` is the programmatic entry point (used by
  wheel and pinch handlers).

Reading the current zoom elsewhere (e.g. image-transform locked ring) parses the
`scale(...)` value out of `#ss-designer-canvas.style.transform`.

---

## Text editor

`js/text-editor2.js`. A modal (`#ss-text2Popup`, all ids/classes
`ss-text2-*`) with one toolbar row and a live preview that shows the final
layout. Features: any Google Font by name, recent fonts first, "Poster"
equal-width rows, and a color panel (canvas palette with complements,
Spectrum/Grid/Sliders, hex, eyedropper; color math in `color-utils.js`).

- The **Add Text** sidebar button (`#ss-addTextBtn`) calls `open()`, or
  `open(selected)` when a text box is selected (the button then reads
  "Update Text"). Double-click on a `.ss-text2-element` also opens it.
- `window.SSTextEditor2` — `open, close, openForPolaroid, isText2Element,
getSelected, updateAddTextButton, renderContentToElement,
registerWithImageTransform`.

Applying (`handleApply`) creates a new `.ss-text2-element` centered on the
current slide, adds it to `layerState.layers` (`type: 'text'`, `isText2: true`)
at z-index ≥ 200, wires `makeElementDraggable` / `makeElementSelectable`,
registers it with `SSText2Transform`, and calls `saveState()`; or it updates the
box being edited. For a polaroid image it writes the text to the polaroid lip
instead.

`window.SSText2Transform` (`js/text2-transform.js`) — `register, select,
deselectAll, getSelectedElement, hasSelected, isText2, deleteSelected,
duplicateSelected, toggleLock`.

---

## Export

`js/export.js`.

1. `renderFullCanvas()` — draws background + snapshot of `#ss-image-canvas`
   (via `SSImageTransform.prepareSnapshot()` to hide selection outlines) + all
   text layers sorted by z-index onto one full-size canvas, clipped to canvas
   bounds. Rich text is parsed into styled runs (`TAG_STYLES`,
   `collectRuns`/`mergeRunStyle`) so bold/italic/etc. survive export.
2. `exportCanvasZip(filename)` — splits that single snapshot into:
   - `fullsize.png`,
   - `9-16 Stories/slide_N.png` (1080×1920),
   - `4-5 Post/slide_N.png` (1080×1350),
   - `1-1 Square/slide_N.png` (1080×1080),
   - `3-4 Post/slide_N.png` (1080×1440),
   - `1.91-1 Wide/slide_N.png` (1080×566),
     each cropped **where its guides sit** (centred until moved), packaged
     with an in-file ZIP builder (`makeZip`). Returns
     `{ sections, files, filename }`.
3. `downloadBackup(filename)` — JSON (format `version` 1.1) of `canvasState`,
   the uploaded `images` (bitmaps as PNG data URLs), the layers
   in the undo snapshot shape, and the history stacks without
   images. `loadBackupFromFile(file)` restores it as one undo step.
4. Templates — `saveTemplate(filename)` downloads the project without the
   uploaded images; `openLoadBackupDialog()` restores it like a backup.

---

## Guidance overlays

`js/guidance.js` builds a single `#ss-guidance-overlay` (pointer-events: none,
z-index 100000) inside the designer canvas containing, per section:

- **slide separators** (1 px, `x = i * 1080`, color adapts to slide background),
- **center lines** (blue: one horizontal at y=960, vertical at each `x = s*1080 + 540`),
- **SoMe guides**: a top/bottom line pair each for 1:1, 4:5, 3:4 and 1.91:1, and
  the label "9:16 Stories #N",
- labels (`ss-guide-label`, z-index 100002). Dragging a format's label moves its
  pair on every slide; the position is kept in `localStorage`.

The transparency slider (`#ss-transparencySlider`) drives
`guidanceState.active`-gated overlay opacity via
`updateGuidanceTransparency()`. Toggling "SoMe Guides"
(`toggleGuidance`) adds/removes the overlay and enables/disables the slider.

---

## Global bridge inventory

Every `window.*` bridge assigned in `js/`. `js/selfcheck.js` checks the ones in
`REQUIRED_BRIDGES` at load:

| Bridge                                                                                                                                                                                      | Defined in            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `layerState, canvasState, guidanceState, magnetState, historyState, freeMoveState`                                                                                                          | `state.js`            |
| `saveState`                                                                                                                                                                                 | `history.js`          |
| `makeElementDraggable, makeElementSelectable, selectLayer, updateImageToolUIForSelection, toggleMultiSelectMode, groupElements, ungroupLayer, toggleGroupSelected, updateLayerOrderButtons` | `selection.js`        |
| `createResizeHandles, getResizeHandlesForElement, setupRotationHandler, adjustTextElementSize, addTextElement, setupTextResizeHandlers, SSText`                                             | `ui-helpers.js`       |
| `updateImageToolButtons`, `_pendingUploads` (upload queue until `image-transform.js` loads)                                                                                                 | `layers.js`           |
| `snapToGuidelines, snapElementAt, snapBox, snapReset`                                                                                                                                       | `guidance.js`         |
| `Designer` (+ export/backup/template functions)                                                                                                                                             | `designer.js`         |
| `SSImageTransform, SSImage, ImageTransform, importImageToCanvas, setupImageResizeHandlers, applyImageEffectsToElement, updateLayerVisibleRect, resetCrop, updateHandlePositions`            | `image-transform.js`  |
| `SSTextEditor2`                                                                                                                                                                             | `text-editor2.js`     |
| `SSText2Transform`                                                                                                                                                                          | `text2-transform.js`  |
| `refreshBackgroundPalette`                                                                                                                                                                  | `background-color.js` |

---

## Key DOM ids

`ss-designer-canvas`, `ss-canvasScroll`, `ss-canvasContainer`, `ss-image-canvas`,
`ss-guidance-overlay`, `ss-workspace`, `ss-workspacePlaceholder` — workspace.

`ss-uploadImagesBtn`, `ss-addTextBtn`, `ss-guidanceBtn`, `ss-magnetBtn`,
`ss-transparencySlider` (+`ss-transparencyThumb`, `ss-transparencyFill`,
`ss-transparencyValue`), `ss-slideColorPicker`, `ss-slideColorHex`,
`ss-addSection`, `ss-removeSection`, `ss-sectionCount`, `ss-resolutionDisplay`.

Zoom: `ss-slider`, `ss-sliderThumb`, `ss-sliderFill`, `ss-zoomValue`,
`ss-fitAllBtn`, `ss-freeMoveBtn`.

Tools: `ss-flipHorizontalBtn`, `ss-flipVerticalBtn`, `ss-duplicateImageBtn`,
`ss-deleteImageBtn`, `ss-replaceImageBtn`, `ss-lockImageBtn`,
`ss-dropShadowBtn`, `ss-grayscaleBtn`, `ss-selectMultipleBtn`, `ss-groupBtn`,
`ss-moveToTopBtn`, `ss-moveUpBtn`, `ss-moveDownBtn`, `ss-moveToBottomBtn`.

Misc: `ss-exportBtn`, `ss-backupBtn`, `ss-saveTemplateBtn`, `ss-loadBackupBtn`,
`ss-restoreDefaultsBtn`, `ss-projectName`, `ss-clearButton`, `ss-themeToggle`,
`ss-menuToggle`, `ss-logoHeader`, `ss-aboutPopup`, `ss-text2Popup`,
`ss-slideColorPicker`, `ss-undoBtn`, `ss-redoBtn`.

---

## Key CSS classes

| Class                                                                   | Purpose                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.ss-designer-canvas`                                                   | The 1080×N surface; gets `transform: scale()` + `--ss-zoom`.                                                                                                                                 |
| `.ss-image-element` / `.ss-text-element`                                | DOM layers; `position: absolute`, `cursor: grab`.                                                                                                                                            |
| `.ss-image-element.selected`                                            | Green selection outline (overridden to none in an earlier rule — the visible one is at the bottom of the file).                                                                              |
| `.ss-image-element.ss-locked.selected::after`                           | **Locked ring** (only visible while the locked element is selected): `box-shadow: inset 0 0 0 calc(5.25px / var(--ss-zoom, 1)) rgba(231,76,60,.85)`. Constant 5.25 px on screen at any zoom. |
| `.ss-resize-handles` / `.ss-resize-handle`                              | Selection handles; shown via `.selected .ss-resize-handles { display: block }`.                                                                                                              |
| `.ss-rotation-handle`                                                   | Rotation handle below the element.                                                                                                                                                           |
| `.ss-slide-separator`                                                   | 1 px section divider.                                                                                                                                                                        |
| `.ss-guide-label`                                                       | Small black labels (1:1, 4:5, 9:16 #N).                                                                                                                                                      |
| `.ss-guideline-label`                                                   | Legacy CSS for a snap distance label (not currently created by any JS).                                                                                                                      |
| `.ss-slider` / `.ss-slider-thumb` / `.ss-slider-fill`                   | Zoom + transparency sliders.                                                                                                                                                                 |
| `.ss-polaroid-frame` / `.ss-polaroid-window` / `.ss-polaroid-lock-icon` | Polaroid frame style + lock badge.                                                                                                                                                           |
| `.ss-active`                                                            | Active-state highlight for guidance/magnet buttons.                                                                                                                                          |
| `.ss-dark-mode`                                                         | Body-level dark theme.                                                                                                                                                                       |
| `.ss-sidebar-visible` / `.ss-sidebar-hidden`                            | Sidebar visibility.                                                                                                                                                                          |
| `.ss-disabled`                                                          | Disabled control state.                                                                                                                                                                      |
| `.ss-hidden`                                                            | `display: none` initial state for popups and the canvas container; JS shows them by setting `style.display`.                                                                                 |

---

## Conventions & gotchas

- **No build step.** ES modules served statically; `index.html` must be loaded
  over HTTP for `import` and the Service Worker to work (`dev-server.ps1`).
- **Bridge pattern.** Cross-module calls go through `window.*` guarded with
  `typeof window.x === 'function'` so a missing module never throws. Always add a
  bridge when a new module needs to be callable from another, and keep
  `selfcheck.js`'s `REQUIRED_BRIDGES` in sync.
- **Canvas vs DOM images.** Uploads go to the canvas path only; restore goes
  through the DOM path and is adapted back into the canvas. Don't "fix" one path
  without the other — `getSnapRegions`, lock rings, flips and crop all exist in
  both.
- **Rotation units.** Canvas images store rotation in **radians**;
  DOM/text layers store it in **degrees** (and inside the CSS `transform`
  string). Mind the conversion at boundaries.
- **Zoom coupling.** Fixed-size CSS decorations inside the scaled canvas appear
  to shrink with zoom. Anything that must stay a constant _screen_ size (like the
  locked ring) must divide by `--ss-zoom` (CSS) or by `img.scale * zoom` (canvas).
- **Snapping thresholds.** `SNAP_THRESHOLD = 8`, `SNAP_RELEASE_THRESHOLD = 12`
  in canvas-space px. Always call `snapReset()` at the start/end of a gesture or
  stale glue state will yank the element.
- **State dedup.** `saveState()` skips pushes when the serialized state is
  unchanged — don't rely on it being called after every mutation for history
  boundaries.
- **Save often.** Many handlers call `window.saveState()` after mutations; if you
  add a new mutation path, mirror that.

---

## License

MIT, see [LICENSE](LICENSE).

Contributors and AI agents follow AGENTS.md.

<!-- prettier-ignore-start -->
<!-- controlroom-credit -->
Built with [Control Room](https://github.com/klangche/Control-Room).
<!-- prettier-ignore-end -->
