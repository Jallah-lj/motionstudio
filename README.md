# MotionStudio

A browser-based animation editor. Milestone 1 delivered the editor foundation: a
desktop-style workspace, an interactive Konva canvas, layer and property
management, undo/redo and local project persistence. Milestone 2 adds keyframe
animation, image layers, copy/paste/duplicate and snapping. The document model
is ready for cloud projects (Supabase) and a future Windows desktop build.

> Note: the editor is 2D (Konva.js is a 2D canvas library). 3D would need a
> different rendering engine (e.g. Three.js) and is not part of Milestone 1.

## Features

- **Workspace**: top bar (project name, New, Save, Projects menu, save indicator, undo/redo, Preview), tool bar, canvas with zoom / fit-to-screen, properties + layers inspector, timeline with frame ruler, scrubbable playhead, layer rows and current-frame readout.
- **Canvas** (react-konva): create rectangles, circles/ellipses and text by clicking or dragging; select (Shift/Ctrl for multi-select), drag, resize and rotate with the Konva Transformer; delete; nudge with the arrow keys. The canvas resolution is configurable (default 1280×720) and scales to fit the window.
- **Layers**: rename (double-click), delete, hide/show, lock/unlock, reorder (buttons or drag-and-drop), select from the list or the timeline.
- **Properties**: X/Y, width/height, rotation, opacity, fill colour, visibility, lock, corner radius, and text content/size/style/alignment. With nothing selected you get the project settings: resolution, background, fps and duration.
- **Persistence**: debounced autosave to `localStorage`, a manual save (Ctrl+S), restore after refresh, recent projects, and JSON import/export. All stored and imported data is validated with Zod.
- **Preview**: plays the timeline at the project fps with the editing overlays hidden and the canvas clipped to its bounds.
- **Keyframe animation** (Milestone 2): click ◇ next to X, Y, W, H, rotation or opacity to animate that property. Once a property is animated, editing it at the playhead (in the panel, by dragging, resizing or nudging on the canvas) adds or updates a keyframe at that frame. The timeline shows keyframes per layer (expand a layer for per-property tracks). Click a keyframe to select it and jump to it, Shift-click to add to the selection, drag to retime, press Delete to remove, and pick an easing (linear, ease in/out/in-out, hold). Removing a property's last keyframe keeps the value it had at the playhead.
- **Image layers** (Milestone 2): import PNG, JPEG, WebP or GIF with the Image tool (`I`) or by dropping a file on the canvas. Images are decoded and re-encoded in the browser (at most 2048 px), so only clean bitmap data is stored. Images live in a project asset library shared by duplicated layers, and unused images are removed when their layers are deleted.
- **Editing** (Milestone 2): copy, cut, paste and duplicate layers, including their animation and images.
- **Snapping** (Milestone 2): dragged objects snap to the canvas edges and centre and to other objects, with pink guides. Toggle it with the magnet button, or hold `Alt` while dragging to bypass it.

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Select / Rectangle / Circle / Text tool | `V` / `R` / `O` / `T` |
| Import image | `I` |
| Copy / Cut / Paste / Duplicate | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+D` |
| Delete selected keyframes | `Delete` (when keyframes are selected) |
| Delete selection | `Delete` / `Backspace` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` |
| Save | `Ctrl+S` |
| Select all | `Ctrl+A` |
| Nudge (1 px / 10 px) | Arrow keys / `Shift`+Arrow keys |
| Zoom in / out / fit | `Ctrl +` / `Ctrl -` / `Shift+1`, or `Ctrl`+mouse wheel |
| Pan | Mouse wheel (`Shift` for horizontal) |
| Play / pause | `Space` |
| Deselect / cancel tool / stop preview | `Esc` |

## Technology stack

React 19 · TypeScript (strict) · Vite 8 · Konva + react-konva · Zustand · Zod · CSS Modules · Vitest · Playwright · Cloudflare Pages.

## Architecture

```
src/
  app/            App bootstrap, route table, editor page shell
  components/
    layout/       TopBar, LeftToolbar, RightPropertiesPanel, BottomTimeline, menus, notifications
    ui/           Reusable inputs (NumberField, ColorField, IconButton)
  editor/
    canvas/       AnimationCanvas, CanvasObject, CanvasTransformer, ZoomControls
    layers/       LayerPanel, LayerItem
    properties/   PropertiesPanel
    tools/        Tool definitions (Selection, Rectangle, Circle, Text)
  engine/         Framework-free core: types, Zod schema, serializer and migrations,
                  layer operations, keyframe editing operations, project factory,
                  keyframe interpolation
  stores/         Zustand stores: project (document, layers, history), selection, canvas (viewport), editor (UI)
  services/
    persistence/  ProjectRepository interface, localStorage implementation, autosave controller
    project-session.ts  Startup restore, new/open/import/export, manual save
    clipboard.ts        In-app copy/cut/paste/duplicate
    image-import.ts     Image validation and safe re-encoding; image-placement.ts adds them to the canvas
  hooks/          Keyboard shortcuts, playback clock, selection pruning
  styles/         Design tokens and global styles
  utils/          IDs (UUID v4), math, viewport math, formatting
tests/
  unit/           Vitest suites
  e2e/            Playwright suites
```

Key decisions:

- **The engine is pure.** `src/engine` knows nothing about React, Konva or storage. Layer operations are immutable functions, so history and React rendering can rely on reference equality.
- **Animation is separate from rendering.** The canvas draws `resolveLayerAtFrame(layer, frame)`. Keyframe editing (`engine/keyframe-operations.ts`) is pure functions. Edits go through `editLayers(patches, frame)`, which keyframes animated properties and changes the rest directly.
- **Persistence sits behind an interface.** Stores and UI call `services/project-session.ts`, which talks to a `ProjectRepository`. A Supabase repository can replace or wrap `LocalStorageProjectRepository` without touching the UI.
- **Data is versioned.** Every project has `schemaVersion`. `project-serializer.ts` runs migrations before validation. v1 → v2 added the image asset library, and existing saved projects upgrade automatically.
- **Undo/redo** keeps immutable project snapshots (up to 100). Rapid edits to one field are merged into a single step.

## Prerequisites

- Node.js **20.19+ or 22.12+** (the repo pins 22 in `.node-version`)
- npm 10+

## Installation

```bash
npm install
npx playwright install chromium   # only needed for E2E tests
```

## Running locally

```bash
npm run dev        # http://localhost:5173
```

## Testing

```bash
npm run typecheck  # TypeScript project build (app, tests, configs)
npm run lint       # ESLint
npm run test       # Vitest unit tests
npm run test:watch # Vitest in watch mode
npm run test:e2e   # Playwright: builds, serves the production bundle with the production CSP, runs browser tests
```

## Building

```bash
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally (with the same security headers as production)
```

## Deployment (Cloudflare Pages)

The app is a static SPA. It has no server code and no secrets.

### Option A: Git integration (recommended)

1. Push this repository to GitHub.
2. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and select the repository.
3. Use these build settings:
   - Framework preset: **None** (or Vite)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable (optional): `NODE_VERSION=22`. `.node-version` already pins it.
4. Save and deploy. Every push to the production branch redeploys, and pull requests get preview URLs.

### Option B: Direct upload from your machine

```bash
npx wrangler@4 login          # opens a browser to authorise your Cloudflare account
npm run deploy:pages          # builds and uploads dist/ to the "motionstudio" Pages project
```

### SPA routing and headers

- There is no `404.html`, so Cloudflare Pages serves `index.html` for unknown paths (SPA mode). `src/app/routes.tsx` then decides what to render.
- `public/_headers` sets the Content-Security-Policy (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, …), `X-Content-Type-Options`, `Referrer-Policy` and long-lived caching for hashed assets. `vite preview` and the E2E suite use the same headers, so CSP regressions get caught in tests.

### Environment configuration

Milestone 1 needs **no environment variables**. See `.env.example` for the variables reserved for Milestone 3. Anything prefixed `VITE_` is compiled into the public bundle. Only ever put public values there, such as the Supabase URL and the *anon/publishable* key. Service-role keys and other secrets must stay server-side (Supabase Edge Functions or Cloudflare Functions secrets). When Supabase is added, extend `connect-src` in `public/_headers` with the project URL.

## Security notes

- Imported and stored projects are parsed with `JSON.parse` and schema-validated. They are never evaluated, and unknown keys are stripped. Size limits apply: 5 MB for imports, 10 MB for stored data.
- Malformed `localStorage` data never crashes startup. It is moved to a `motionstudio.v1.recovery.*` key and the user is told.
- All user text (layer names, text content, notifications) is rendered as React text or drawn on the canvas. The app has no `dangerouslySetInnerHTML`.
- Colours and font families are validated with strict patterns so they can't smuggle CSS or URLs.
- Images are accepted only as PNG, JPEG, WebP or GIF (never SVG). They are decoded with `createImageBitmap` and re-encoded on a canvas. Stored images must be base64 PNG/JPEG/WebP `data:` URLs that match their declared type, and every image layer must reference an existing asset.

## Current limitations

- One scene per project in the UI. The data model already supports several.
- Objects rotate around their top-left corner, not their centre.
- Only numeric properties can be animated. Colour and text keyframes, custom bezier easing curves and onion-skinning are not available yet.
- Snapping works when dragging a single object, not a multi-selection or while resizing.
- No grouping or marquee (drag-box) selection. The clipboard is in-app only, not shared with other apps.
- Projects live only in this browser's `localStorage` (about 5 MB). Images count against that limit, so a few large images can fill it. Use **Projects → Export** for backups.
- No video export.

## Roadmap

- **Milestone 2: Animation** (done). Keyframe creation and editing, easing, image layers, copy/paste/duplicate, snapping.
- **Milestone 2.5: Polish.** Centre-based rotation, grouping, marquee selection, colour keyframes, bezier easing editor, onion-skinning, assets in IndexedDB to lift the storage limit.
- **Milestone 3: Cloud.** Supabase auth, cloud project storage through a `SupabaseProjectRepository`, sync and conflict handling, asset storage.
- **Milestone 4: Export and sharing.** MP4/WebM/GIF rendering, share links, templates.
- **Milestone 5: Desktop.** A Windows installer (Tauri or Electron) built from the same codebase, with native file access.
