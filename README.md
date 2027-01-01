# MotionStudio

A browser-based animation editor. Milestone 1 delivered the editor foundation: a
desktop-style workspace, an interactive Konva canvas, layer and property
management, undo/redo and local project persistence. Milestone 2 adds keyframe
animation, image layers, copy/paste/duplicate and snapping. Milestone 3 adds
optional accounts (Firebase Authentication) and cloud project sync (Cloud
Firestore). Milestone 4 adds MP4, GIF and Lottie export and read-only share
links. Milestone 5 adds a Windows desktop app built from the same code. Milestone 6
adds sounds, ready-made text styles, transitions and stickers, clip timing and 8K
video export.

> Note: the canvas is 2D (Konva.js). Depth, solid objects and fire are drawn by the
> app's own WebGL shaders and placed on it, so no 3D engine is needed.

## Features

- **Workspace**: top bar (project name, New, Save, Projects menu, save indicator, undo/redo, Preview), tool bar, canvas with zoom / fit-to-screen, properties + layers inspector, timeline with frame ruler, scrubbable playhead, layer rows and current-frame readout.
- **Home**: a full page with *Start with my photos*, blank canvases, unfinished projects and moving template posters. On phones the offer to install the app comes first.
- **Full productions**: Home → **Produce a full film**, or Library → Production. Choose one of 19 kinds (short film, trailer, documentary, music video, wedding, commercial, news, interview, vertical series and more) and a timeline is laid out with its parts, planned shots, opening title, name titles, colour, cinema frame, its own music and rolling credits (`engine/production-kinds.ts`, `engine/production.ts`). **Plan** lists every shot with how to film it, takes clips in order, saves a shot list as CSV and copies chapters for YouTube. **Finish** has a delivery checklist, cinema frames, scopes (brightness, RGB parade, vectorscope), mastering to −14, −16, −23 or −27 LUFS (ITU-R BS.1770, `engine/loudness.ts`), WAV stems, rolling credits from plain text, and SRT and VTT files in and out. The plan is stored in `scene.plan`.
- **Master exports**: MP4 at 24, 25, 30, 50 or 60 fps, and **Master file** for a much higher bitrate.
- **Songs written by the app**: Library → Audio → Music. Every song has a number, so an automatic edit gets music no other video has (`audio/music/`, `services/music/made-songs.ts`). Tap a song to hear it, drag its waveform to choose where it begins, then **Use**: the first song plays under the whole video and ends softly with it. Change a song, save favourites, take the sound out of a video, or separate it from its clip (`services/music/add-song.ts`).
- **Text to speech**: Library → Audio → Voice. Ten English voices read a text or the captions on the user's computer. The model (Supertonic, OpenRAIL-M licence, 263 MB) is downloaded from Hugging Face the first time (`services/voices/`).
- **Script to video**: Home → **Script to video** makes a shot, a voice and captions for every sentence, with music (`engine/narration.ts`).
- **Edit by words**: Library → Text → Captions. Cutting a word cuts picture, voice and captions; “um”, “uh” and long pauses are found for you (`cutTime` in `engine/ripple-operations.ts`).
- **Translated captions** use the translator built into Chrome on computers.
- **Recorder**: Home → **Record** or Library → Media. Camera, screen or both, with a teleprompter (`services/screen-recorder.ts`).
- **Steady camera and subject follow**: Properties → Speed → Camera. “Make other sizes” uses the second to keep people in view (`engine/steer.ts`, `services/steer-video.ts`).
- **Without the singer**: a voice effect for stereo songs that takes out what is in the middle.
- **Retouch**: photos and videos have skin smoothing, light and tone, and up to 16 places to brighten, soften, sharpen or reshape, which can follow a face in a video (`engine/retouch.ts`, `render/retouch-shader.ts`).
- **Voice effects**: room, hall, echo, phone, radio, megaphone, robot, underwater and double, for any sound or clip.
- **Titles and motion graphics**: Library → Text → Titles and Elements → Motion add several prepared layers as a group at the playhead (`engine/title-sets.ts`).
- **Example photos**: templates open with example pictures in the empty places. They still count as empty until they are replaced, and the export says so.
- **Shapes**: 49 ready shapes in Library → Shapes (on phones: the Elements button), from triangles, stars and hearts to arrows, speech bubbles and ribbons. They are real outlines (`engine/shapes.ts`): resizing, colours, gradients, outlines, shadows and keyframes all work, and they stay sharp in every export.
- **Canvas** (react-konva): create rectangles, circles/ellipses and text by clicking or dragging; select (Shift/Ctrl for multi-select), drag, resize and rotate with the Konva Transformer; delete; nudge with the arrow keys. The canvas resolution is configurable (default 1280×720) and scales to fit the window.
- **Layers**: rename (double-click), delete, hide/show, lock/unlock, reorder (buttons or drag-and-drop), select from the list or the timeline. The list starts folded to a slim bar that shows how many layers there are and which one is selected, so the settings above have the room; the choice is remembered on the device.
- **Properties**: X/Y, width/height, rotation, opacity, fill colour, visibility, lock, corner radius, and text content/size/style/alignment. With nothing selected you get the project settings: resolution, background, fps and duration.
- **Accounts and cloud sync** (Milestone 3): sign up or sign in with Google, or with email and password (with password reset). The sign-in screen pairs an animated preview of the editor with the form: Sign in / Create account tabs, a show/hide password toggle, a Caps Lock warning, a password strength meter, email checks before anything is sent, and a "Continue without an account" option. When signed in, every autosave also goes to your account, so projects open on any device. The account menu shows sync status, asks you to verify your email, and has **Sync now**, **Sign out** and **Delete account**. If a project was also changed on another device, syncing pauses and you choose: keep both, keep this version, or use the other one. Projects can be deleted from the Projects menu. The project list marks cloud projects with a cloud icon. Signing in is optional: signed out, MotionStudio works exactly as before and saves on this device.
- **Persistence**: debounced autosave to IndexedDB (projects of any size; pictures, sounds and videos are stored apart from the project, so saving stays quick), a manual save (Ctrl+S), restore after refresh, recent projects, and JSON import/export. All stored and imported data is validated with Zod.
- **Preview**: plays the timeline at the project fps with the editing overlays hidden and the canvas clipped to its bounds.
- **Keyframe animation** (Milestone 2): click ◇ next to X, Y, W, H, rotation, opacity or fill to animate that property. Once a property is animated, editing it at the playhead (in the panel, by dragging, resizing or nudging on the canvas) adds or updates a keyframe at that frame. The timeline shows keyframes per layer (expand a layer for per-property tracks). Click a keyframe to select it and jump to it, Shift-click to add to the selection, drag to retime, press Delete to remove, and pick an easing (linear, ease in/out/in-out, hold). Removing a property's last keyframe keeps the value it had at the playhead.
- **Image layers** (Milestone 2): import PNG, JPEG, WebP or GIF with the Image tool (`I`) or by dropping a file on the canvas. Images are decoded and re-encoded in the browser (at most 2048 px), so only clean bitmap data is stored. Images live in a project asset library shared by duplicated layers, and unused images are removed when their layers are deleted.
- **Video clips**: import MP4, MOV or WebM (any size, several at once) with the same tool or by dropping files on the canvas. Trim, split, move in time, animate and layer them like anything else; their sound has a volume and mute. MP4 export decodes the exact picture for every frame.
- **Speed** (Milestone 7): play a video at 0.25× to 4×, with its sound. The clip gets longer or shorter so the same part is shown.
- **Light and colour**: 32 cinema looks shown on the user's own picture, one-tap **Fix the light**, and sliders for skin smoothing, brightness, contrast, highlights, shadows, saturation, warmth, tint, cinema tone, glow, fade, film grain, vignette and blur. They work on photos and videos, with one button to use the same on all of them, and look the same in Safari on iPhones, which has no canvas filters: the work is done on the graphics card (`render/picture-grade.ts`). Skin smoothing goes by colour, so it finds skin from very light to very dark but can also soften things of the same colour, such as sand or wood.
- **Crop** (Milestone 7): by side or to a shape, with rounded corners.
- **Send to TikTok**: Export > Send to TikTok makes the video and puts it in the user's TikTok inbox as a draft, to finish and post there. It passes through the website's server (`server/tiktok.ts`), which keeps nothing: the permission lives encrypted in a cookie of the user's browser. See [Send to TikTok](#send-to-tiktok) for the setup.
- **85 pro effects**: Library > Effects. Film, retro screens, glitch, light, lens, glass and water, print and art, weather and movement, each previewed live, on your own photo when one is selected. For a photo, video, text or shape, or for the whole video as an adjustment layer. Up to three per layer, with strength and, where it makes sense, size, speed, direction and colour. They are drawn on the graphics card (`render/effect-shaders.ts`) by the same renderer in the editor, exports and share links; Lottie cannot hold them and says so.
- **77 pro transitions, in one place**: Library > Transitions, which every **Transitions** button opens. Whip pans, light leaks, glitches, page turns, a cube, glass, fire and more, each previewed between two photos, with search, groups, length, direction and colour. Without a selection they go on the cut closest to the playhead, and one button puts the same one on every cut; anything selected can also arrive or leave with one. They are drawn on the graphics card by our own shaders (`src/render/transition-shaders.ts`), listed in `src/engine/pro-transitions.ts`. The basic ones (fade, crossfade, slide, zoom, scale, turn) and shapes that pass over the whole screen are groups of their own. All are settings on the layer (`src/engine/layer-transitions.ts`), never keyframes, so removing one gives back what was there. A Lottie file gets a fade instead of a pro one.
- **One category per tool**: Media, Audio, Text, Elements, Effects, Transitions and Brand on the left (`src/components/layout/library-groups.ts`; on phones Text and Elements have buttons of their own and the Library has the rest), drawing tools under them, and the properties on the right split into Text, Basic, Speed, Audio, Look, Cut out and Motion, showing only what fits the selected layer.
- **Slow motion for the whole scene**: Speed next to the timeline plays everything, with its sound, at 0.5×, 0.25× or any speed down to 0.1×. Pictures between two frames are drawn, not repeated. The speed isn't part of the project; export starts at the same speed and can use another one.
- **Smooth slow motion**: below normal speed, exported videos blend neighbouring pictures. The preview shows the plain pictures.
- **Gradients** (Milestone 7): straight or round gradients with transparency for shapes and text.
- **Beat markers** (Milestone 7): **Mark the beats** finds the beat of a sound and puts markers on the ruler; `M` adds one by hand. Clips, keyframes and the playhead snap to them (hold `Alt` to ignore them).
- **Automatic captions** (Milestone 7): Library → Text turns speech into captions you can edit, in 19 languages. Speech recognition runs on the user's computer; the 77 MB model is downloaded from Hugging Face the first time.
- **Timeline zoom** (Milestone 7): buttons or `Ctrl` + scroll, one button to see everything, and pictures along video and photo bars.
- **Editing** (Milestone 2): copy, cut, paste and duplicate layers, including their animation and images.
- **Sounds** (Milestone 6): the **Library** (`L`) writes songs of its own in 18 styles, has about 80 sound effects, and imports MP3, WAV, OGG, M4A or FLAC files up to 100 MB (or drop one on the canvas). Sounds sit on the timeline with their waveform: drag to move, drag the ends to trim, and set volume, fades and mute in the properties panel. They play in time with the animation and are included in MP4 exports and share links.
- **Music search**: the Library's **Music** tab searches openly licensed songs from around the world in the Internet Archive (label, Jamendo and Free Music Archive collections). Play a song, then add it at the playhead. Only CC BY and CC0 music is shown unless you include CC BY-NC (non-commercial). The artist and licence are saved with the project and shown in the properties panel and share links, with a button to copy the credit.
- **Adjustable panels**: drag the left edge of the properties panel, the top edge of the timeline, or the line between Properties and Layers. Arrow keys work too, a double-click resets, and sizes are remembered on the device.
- **Appearance** — Use the sun or moon to switch themes (on phones: **Projects → Settings**). It follows the device from the start, and again once you switch back to what the device uses. **Projects → Settings** offers System, Light and Dark. Settings also offers installation and Windows downloads on supported devices.
- **Text styles, transitions and stickers** (Milestone 6): 48 text styles in eight kinds, each drawn by the engine, seven transitions across the whole screen, placed at the playhead, and about 1,500 emoji with search and movement, all from the Library. Any layer can have an outline, a shadow or glow, and a scale.
- **Clip timing** (Milestone 6): drag the ends of a layer's bar to choose when it appears and disappears, and press `S` to split the selected layers or sound at the playhead.
- **Export** (Milestone 4): **Export** in the top bar renders the scene to **MP4** with sound (using the browser's WebCodecs encoder, up to **8K**, 7680 px on the longest side), **GIF** (10–30 fps, up to 1280 px) or **Lottie JSON** (vector, plays in lottie-web and the iOS/Android Lottie players). Video is rendered frame by frame in a Web Worker with a progress bar and Cancel, and nothing is uploaded. The export screen plays the finished video and asks where it is going (Reel or Status, Post, Feed post, YouTube); choosing another shape changes only the exported file. *Quick share*, *High*, *4K* and *8K* set the quality, and the exact size can still be picked.
- **Share links** (Milestone 4): signed in, **Share** publishes a read-only snapshot of the open project and gives you a link (`/share/<id>`). Anyone with the link can watch it with play/pause and a scrubber, without an account and without seeing the editor or your other projects. **Update to current version** republishes your latest edits to the same link, and **Stop sharing** revokes it immediately.
- **Auto edit** (Milestone 8): photos, clips and a song become a finished video. Cuts fall on the beat, songs start at their liveliest part, and pictures of another shape are shown whole on a blurred copy. There are 73 styles in seven groups, previewed with the user's own pictures: whip pans, zooms through the picture, strips, shaped openings, colour splits, cards, film, walls and tables with a moving camera, pictures on a television, phone, laptop, billboard or front page, pictures that burn away, cards turning in 3D, animated graphics and moving titles (`engine/edit-styles.ts` describes them; `edit-cuts.ts`, `edit-stages.ts`, `edit-props.ts` and `edit-overlays.ts` build them); **Try another style** keeps the pictures, song and words for the next version. The result is made of ordinary layers, so all of it can be changed.
- **Other sizes**: Projects → Make other sizes copies a project into Reel, Portrait, Square or Wide. Pictures refill the canvas, titles stay together and inside it, and animations move along. The original is not touched.
- **Moving captions**: the word being spoken changes colour, gets a box, grows, or appears as it is said.
- **Background removal**: finds people in photos and video on the user's computer. The model is downloaded once: 7 MB (MODNet), or 44 MB (ORMBG) for photos where hats, bags and flowers should stay. Both are Apache 2.0. A video takes roughly 6 seconds of work per second on an 8-thread laptop. **Green screen** removes one colour live.
- **Pencil cut-out**: draw around anything in a photo or video, and the line settles on the edge it is near. A closed line can be pulled into place, then keep, remove or bring back what is inside; an eraser and a restoring brush do the rest. On video the line follows the subject from picture to picture by its movement, colours and drawn shape; where it drifts, correct it at that moment and follow again. Everything runs on the device.
- **Blend**: a photo or video can fade at its edges into what is behind it or into a colour, mix with it (darken, lighten, rich, soft), and take on its light and colours with one button.
- **Voice recording**: Library → Audio → Voice → **Record your voice** adds a voice-over at the playhead while the video plays silently. Up to 10 minutes; the recording stays on the device.
- **Songs for an occasion**: 53 songs by Kevin MacLeod (CC BY 4.0), sorted by Christmas, New Year, birthday, wedding, church, graduation, business and more. The credit is added like for searched songs.
- **My brand**: Library → Brand keeps a name, logo, up to eight colours and two fonts on the device. The colours appear under every colour setting, and one tap adds the logo, a title or the fonts to a video.
- **Motion paths**: arc, wave, loop, circle, zigzag and spiral, or a line drawn by hand, under Properties > Motion. Points and handles are dragged right on the canvas, and an object can turn to face the way it goes. A path is made of ordinary X and Y keyframes with handles (`engine/motion-path.ts`).
- **Graph editor**: the button in the timeline shows every animated value of an object as a curve. Drag keys to change time and value, pull handles to shape the movement, double-click a curve to add a key.
- **Motion tracking**: an object, or the mask of a video, follows something in a video. Put the frame around it and press Follow; it is searched forwards and backwards on the device, and the result is keyframes (`engine/tracking.ts`).
- **Motion blur**: smears fast movement as a camera would, for each object on its own. The same in exports.
- **Masks**: show an object through a box, oval, heart, star or drawn shape, with soft edges, turned around, and with keyframes for place, size and turn. A mask on the canvas is moved and resized by its handles.
- **Adjustment layers**: Library > Effects adds a layer that changes the light and colours of everything below it, for as long as it is on the timeline. It can have a mask and keyframes too.
- **Kinetic text**: turns a text into large moving words in three styles, in time with the beat markers. Letters, words or lines can move in 16 ways and in four orders.
- **Smart choice in auto edit**: looks at the pictures first, on the device. It leaves out blurred, very dark and nearly identical photos, uses the best parts of each clip, and keeps the subject in view when a picture is cropped (`engine/picture-insight.ts`).
- **One-tap effects**: snow, twinkling lights, fireworks, confetti and a gold frame. Effects made of many pieces fold into one row in the layer list and timeline.
- **Visitor totals**: once a day per device the app adds one to that day's totals in Firestore (`usage/{date}`): visits, new people, phones, computers, home screen and Windows app, and each video made, exported or failed. No names, ids or addresses, nothing for people who send Do Not Track or Global Privacy Control, and nothing on localhost (`services/usage-counts.ts`). The totals are readable only in the Firebase console, and need the rules in `firestore.rules` to be published. Anyone can add to them, so read them as a guide, not as exact figures.
- **Help and reporting** — Open **Help** in the editor or **Help Center** on Home. **Report a problem** is available on both Home and the Help Center, under **Projects** and beside errors. It asks what the problem is about, what went wrong and what you did before. You can review your message, optional error and device information before sending.
- **Colour grading**: photos, videos and adjustment layers have RGB curves with the picture's own histogram behind them, eight single colours to turn, strengthen or lighten, and colour wheels for shadows, midtones and highlights. LUTs come in as .cube files (1D and 3D; finer than 33 steps is reduced) and are saved inside the project, once however many clips use them. Settings can be kept as **My looks** on the device, and holding **Hold to compare** shows the picture without them. The sums are in `engine/colour-grade.ts`; the graphics card does the same from lookup tables, in the preview and in every export.
- **Phones and tablets**: tapping with the text tool opens the keyboard at once, and a bar with Edit text, Adjust, Duplicate and Delete appears for whatever is selected.
- **Videos as they were shot**: the first video in an empty project gives the project its exact shape; later ones are shown whole. Adjust → Crop can fill the canvas instead.
- **Named phone buttons**: on phones every main button has its name (Photos, Text, Library, Elements, Adjust, More), rarely used ones wait in the low **More** tray that leaves the picture and timeline in view, no tool is in two places, and three short tips lead through the first video.
- **Home screen app**: phones can install the website (**Install** on the start screen and under the top bar), with picture steps where the browser can't ask by itself. It opens full screen and without internet. `src/service-worker.js` keeps the app's files; `vite.config.ts` writes it to `/sw.js` with the file list of each build. Pages are always loaded fresh when there is internet, so updates arrive by themselves.
- **Start screen**: blank landscape, square and portrait canvases, 110 animated templates in fourteen categories and recent projects. It opens on the first visit and from **New** or the logo.
- **Selecting and grouping**: drag a box on empty canvas to select several objects; group them with `Ctrl+G` so a click selects them together (double-click picks one). Objects rotate around their centre, or their corner if you choose it in the properties panel.
- **Templates**: 110 of them in fourteen kinds, from social and business to logos, learning, technology and 3D (`engine/pro/`), with search, a filter for tall, square and wide, and a large preview (`TemplateDetails`). Every photo spot takes a photo or a video. Objects and materials are the app's own pictures (`assets/props/`) and are saved inside the project; words get smaller where a device's fonts are wider (`services/fit-words.ts`).
- **Pro animations**: 79 ready moves for text, photos, videos and shapes, each with a moving preview, under Properties > Pro animations: entrances, exits, 3D, loops, attention, camera and words (`engine/pro-animations.ts`). They are ordinary keyframes.
- **3D objects**: Look > 3D object gives any text, shape, logo or photo real thickness, rounded edges and a material (matte, glossy, metal, chrome, gold), lit in a calculated photo studio, with a shadow and a mirroring floor. The shader (`render/solid.ts`, WebGL 2) looks along each line of sight into the object and shades it with a physically based model. The same in the editor, exports and share links; flat in Lottie files.
- **Direction of auto edits**: shots follow a rhythm (`rhythmOf`), the camera keeps moving through dissolves, clips ramp their speed, light is balanced before the look (`auto-light.ts`), and a film finish and fades lie over the whole (`layOutFinish`, `layOutFades`).
- **Bundled fonts**: Geist, Geist Mono, Bodoni Moda, Cormorant, Pinyon Script, Caveat, Anton and Archivo Black, all under the SIL Open Font License (`styles/fonts.css`, `services/bundled-fonts.ts`), because phones have neither Impact nor Arial Black.
- **Fire and 3D tilt**: any object can burn, with height, heat and colour, and turn in depth, both with keyframes (`render/fire-and-depth.ts`).
- **Animation tools**: colour keyframes, a custom easing curve editor, onion skin (ghosts of nearby frames), and 22 presets that start at the playhead, grouped into entrances (including a typewriter for text), exits and effects.
- **Windows app** (Milestone 5): the same editor in its own window, with an installer. It opens and saves `.motionstudio` files directly, and `Ctrl+S` keeps writing the project's file once it has one.
- **Phone layout** — Below 700 px, tools sit under the canvas and the inspector opens as a bottom sheet. The project's name in the top bar opens everything about projects: renaming, project files, sizing, sharing, export and recent work, then help and settings, then the account. Sign in or open your profile from the top bar.
- **Snapping** (Milestone 2): dragged objects snap to the canvas edges and centre and to other objects, with pink guides. Toggle it with the magnet button, or hold `Alt` while dragging to bypass it.

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Select / Rectangle / Circle / Text tool | `V` / `R` / `O` / `T` |
| Import photos or videos | `I` |
| Add or remove a marker | `M` |
| Zoom the timeline | `Ctrl` + scroll |
| Library (media, audio, text, elements, effects, transitions, brand) | `L` |
| Split at the playhead | `S` |
| Copy / Cut / Paste / Duplicate | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+D` |
| Delete selected keyframes | `Delete` (when keyframes are selected) |
| Delete selection | `Delete` / `Backspace` |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` |
| Save | `Ctrl+S` |
| New / Open file / Save file as (Windows app) | `Ctrl+N` / `Ctrl+O` / `Ctrl+Shift+S` |
| Select all | `Ctrl+A` |
| Group / Ungroup | `Ctrl+G` / `Ctrl+Shift+G` |
| Nudge (1 px / 10 px) | Arrow keys / `Shift`+Arrow keys |
| Zoom in / out / fit | `Ctrl +` / `Ctrl -` / `Shift+1`, or `Ctrl`+mouse wheel |
| Pan | Mouse wheel (`Shift` for horizontal) |
| Play / pause | `Space` |
| Deselect / cancel tool / stop preview | `Esc` |

## Technology stack

React 19 · TypeScript (strict) · Vite 8 · Konva + react-konva · Zustand · Zod · CSS Modules · Geist and Bodoni Moda (self-hosted) · Vitest · Playwright · Cloudflare Pages · Electron (Windows app).

## Architecture

```
src/
  app/            App bootstrap, route table, editor page shell, read-only share viewer (SharePage)
  components/
    layout/       TopBar, LeftToolbar, RightPropertiesPanel, BottomTimeline, menus, notifications
    ui/           Reusable inputs (NumberField, ColorField, IconButton) and Modal
  editor/
    canvas/       AnimationCanvas, CanvasObject, CanvasTransformer, ZoomControls
    layers/       LayerPanel, LayerItem
    properties/   PropertiesPanel
    tools/        Tool definitions (Selection, Rectangle, Circle, Text)
  engine/         Framework-free core: types, Zod schema, serializer and migrations,
                  layer operations, keyframe editing operations, project factory,
                  keyframe interpolation
  audio/          Sound decoding, built-in sound synthesis, playback, mixing for export
  render/         Konva attribute helpers shared by editor/export/viewer, imperative SceneRenderer
  export/         Video export (main thread renders, encoder.worker.ts encodes GIF/MP4), Lottie exporter
  stores/         Zustand stores: project (document, layers, history), selection, canvas (viewport), editor (UI)
  services/
    persistence/  ProjectRepository interface, IndexedDB implementation (localStorage as fallback), synced (local + cloud) repository, autosave controller
    cloud/        CloudBackend interface, Firebase implementation (loaded on demand), config, auth/sync session
    project-session.ts  Startup restore, new/open/import/export, manual save
    project-files.ts    Project files on disk; desktop.ts is the bridge to the Windows app
    clipboard.ts        In-app copy/cut/paste/duplicate
    image-import.ts     Image validation and safe re-encoding; image-placement.ts adds them to the canvas
  hooks/          Keyboard shortcuts, playback clock, selection pruning
  styles/         Design tokens and global styles
  utils/          IDs (UUID v4), math, viewport math, formatting
tests/
  unit/           Vitest suites
  e2e/            Playwright suites
  desktop/        Playwright suite that drives the Windows app
desktop/          Electron shell with its own package.json: main process, preload bridge, installer settings
```

Key decisions:

- **The engine is pure.** `src/engine` knows nothing about React, Konva or storage. Layer operations are immutable functions, so history and React rendering can rely on reference equality.
- **Animation is separate from rendering.** The canvas draws `resolveLayerAtFrame(layer, frame)`. Keyframe editing (`engine/keyframe-operations.ts`) is pure functions. Edits go through `editLayers(patches, frame)`, which keyframes animated properties and changes the rest directly.
- **Persistence sits behind an interface.** Stores and UI call `services/project-session.ts`, which talks to a `ProjectRepository`. `SyncedProjectRepository` wraps the local repository: it always saves to the browser first, then mirrors to the cloud when signed in. Cloud data is schema-validated exactly like local data.
- **Old projects move to IndexedDB on their own.** On start, `open-repository.ts` copies projects left in `localStorage` by earlier versions, and deletes the originals only once the copies are committed. If that fails, nothing is removed and it is retried next time. When a page closes with unsaved changes, a last copy goes to `localStorage` (the only storage that can be written at that moment) and the next start picks it up.
- **The desktop shell is thin.** `desktop/src/main.ts` serves the web build from a private `app://` address with the same security headers as the website. The page reaches the computer only through the few functions in `desktop/src/bridge.ts`, and never sees file paths.
- **Conflicts are detected, never overwritten silently.** `sync-base-store.ts` remembers which cloud version this browser last saw. A save runs in a Firestore transaction and is refused if the cloud copy is a different version; `conflict-resolution.ts` applies the user's choice. When only one side changed, the newer copy is used without asking.
- **The cloud provider sits behind `CloudBackend`.** `firebase-backend.ts` implements it with Firebase Auth and the Firestore Lite client. The Firebase SDK is loaded on demand (auth about 76 KB, Firestore about 154 KB on first sync), so local-only use stays light. Unit tests use an in-memory fake backend. Another provider could be added by implementing the same interface.
- **Cloud data layout.** `users/{uid}/projects/{projectId}` holds the project name, `updatedAt` and a chunk count. `users/{uid}/projects/{projectId}/chunks/{n}` holds the serialized project split into 700 KB pieces, because Firestore documents are limited to 1 MiB and projects with images can be larger. All pieces are written in one atomic batch.
- **Data is versioned.** Every project has `schemaVersion`. `project-serializer.ts` runs migrations before validation. v1 → v2 added the image asset library; v2 → v3 added groups and the rotation centre (already-rotated layers keep their corner pivot so they look the same); v3 → v4 added sounds, layer timing, scale, outlines and shadows; v4 → v5 added video clips. Existing saved projects upgrade automatically.
- **One renderer, three uses.** The editor canvas, video export and the share viewer all build Konva nodes from `render/layer-shapes.ts`, so exports and shared links look exactly like the editor. `SceneRenderer` draws any frame into an off-screen canvas.
- **Export runs off the main thread where it can.** Frames are drawn on the main thread (Konva needs the DOM), transferred as `ImageBitmap`s to `export/encoder.worker.ts`, and encoded there: GIF with gifenc (per-frame 256-colour palette), MP4 with Mediabunny over WebCodecs (fast-start). H.264 is preferred; when it can't encode the chosen size (usually 8K) the worker tries H.265, VP9 and AV1, and the dialog names the codec before the export starts. One frame is in flight at a time, so memory stays flat for long animations.
- **Lottie is a direct mapping**, not a rasterisation: rectangles and ellipses become shape layers, text becomes text layers, images are embedded, keyframes keep their easing as bezier handles (hold keys stay hold). When width and height keyframes don't line up they are baked per frame.
- **Share links are snapshots.** `shares/{shareId}` (plus `chunks/{n}`) stores a copy of the project with its owner's uid. The id is 22 random base62 characters (about 131 bits), so links can't be guessed. The viewer validates the snapshot with the same Zod schema as any other project data.
- **One schedule for sound.** `engine/audio-operations.ts` works out what plays when; `audio/mixer.ts` applies it both to live playback and to the offline mix that goes into the MP4, so they match. Built-in sounds are synthesised by `audio/sound-library.ts`, so there are no recordings to license.
- **Colours are tokens.** `styles/global.css` defines both themes; components never hardcode interface colours. `public/theme.js` sets the theme before the first paint (a separate file, because the CSP forbids inline scripts) and `stores/theme-store.ts` keeps it in step with the system.
- **Icons live in one file.** `components/icons.tsx` maps what an icon means here to a [Lucide](https://lucide.dev) icon (ISC licence), so they share one grid and line weight.
- **Music search needs no key.** `services/music/music-archive.ts` calls the Internet Archive from the browser, checks every reply with Zod and downloads only the part of a song a project needs (at least 90 seconds, at most 4 MB). Credit links are restricted to archive.org and creativecommons.org when a project is loaded.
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
npm run test:desktop # Playwright: builds and drives the Windows app (see below)
```

## Building

```bash
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally (with the same security headers as production)
```

## Windows desktop app

One-time setup. Electron lives in `desktop/` so that website builds never download it:

```powershell
npm --prefix desktop install
```

```powershell
npm --prefix desktop exec install-electron
```

Then:

```bash
npm run desktop:start  # build and open the app
npm run desktop:dist   # build the installer: desktop/release/MotionStudio-Setup-<version>.exe
```

- The installer is **not code-signed**, so Windows SmartScreen warns about an unknown publisher (**More info → Run anyway**). Removing the warning needs a paid code-signing certificate.
- It installs for the current user, without administrator rights, and links `.motionstudio` files to the app. Uninstalling keeps your projects.
- The app has its own storage, separate from the browser's. Sign in, or use project files, to move projects between them.
- **Updates:** the installed app checks GitHub releases at startup and every four hours, downloads a new version in the background and then shows **Restart to update**. It installs only when the user agrees. **Help → Check for updates** checks on demand. Version 0.1.0 has no updater, so it has to be updated by hand once.
- The website offers the [Microsoft Store version](https://apps.microsoft.com/detail/9NJTSCNNXT70) first. It has no warning and is updated by the Store; each new version needs its own submission in Partner Center.
- Published installers are on the [releases page](https://github.com/Jallah-lj/motionstudio/releases). To publish a new version: raise the version in `desktop/package.json`, run `npm run desktop:dist`, attach `MotionStudio-Setup-<version>.exe`, its `.blockmap` and `latest.yml` from `desktop/release` to a GitHub release tagged `v<version>` (the app finds updates through `latest.yml`), then update `RELEASED_VERSION` in `src/services/desktop.ts` so the site's second download link points to it.
- After changing the logo, run `node desktop/make-icon.mjs`.

## Deployment (Cloudflare Pages)

The public site is https://motionstudioapp.com/. Publish both the apex and www hostnames on the same Pages project. Browser storage is per origin. Leave the original Pages address accessible so users can open and export projects saved there.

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
- `public/_headers` sets the Content-Security-Policy (`script-src 'self'` plus Google's sign-in script, `worker-src 'self' blob:` for the helpers that read and write see-through video, `object-src 'none'`, `frame-ancestors 'none'`, …), `X-Content-Type-Options`, `Referrer-Policy` and long-lived caching for hashed assets. `vite preview` and the E2E suite use the same headers, so CSP regressions get caught in tests.

### Environment configuration

Cloud features read the Firebase **web app config** from `VITE_FIREBASE_*` variables (see `.env.example`):

- `.env.production` is committed and holds the config for the `motionstudio-a0e59` Firebase project, so Cloudflare Pages builds need no extra settings. These values identify the project and are public by design (they ship to every browser). Access to data is enforced by Firebase Authentication and `firestore.rules`.
- `npm run dev` does not read `.env.production`. To use accounts locally, copy the values into `.env.local` (ignored by git). Without them the app runs in local-only mode and hides the Sign in button.
- Never put Firebase service-account keys, admin SDK credentials or any other secret in a `VITE_` variable.

### Firebase setup

The Firebase project `motionstudio-a0e59` (Spark, no-cost plan) has Email/Password sign-in enabled and a Cloud Firestore database in `eur3` (Europe), created in production mode. Its security rules are in `firestore.rules`. If you change them, publish them in the Firebase console (Firestore → Rules) or with:

```powershell
npx firebase-tools@14 deploy --only firestore:rules --project motionstudio-a0e59
```

Share links need the `shares` rules from the same file, published on 21 December 2026.

`public/_headers` allows the browser to connect to `firestore.googleapis.com`, `identitytoolkit.googleapis.com` and `securetoken.googleapis.com`, plus the two Google sign-in addresses above, and nothing else outside the site.

### Google sign-in

Google sign-in is on for the production build. It needs all three of these; for another domain or Firebase project, repeat them:

1. Enable the Google provider in Firebase Authentication → Sign-in method. Under Settings → Authorised domains, add `motionstudioapp.com` and `www.motionstudioapp.com`. Retain the original Pages hostname so users can still sign in there and recover local projects.
2. `public/_headers` allowing `https://apis.google.com` in `script-src` and `https://motionstudio-a0e59.firebaseapp.com` in `frame-src`.
3. `VITE_GOOGLE_SIGN_IN=true` in `.env.production`. Remove it to hide the button.

If someone signs in with Google using the address of an existing password account whose email was never verified, Firebase keeps the account and its projects but removes the password. They can set a new one with **Forgot password?**.

## Security notes

- Imported and stored projects are parsed with `JSON.parse` and schema-validated. They are never evaluated, and unknown keys are stripped. Project files with videos keep the videos outside the JSON; every length in the file is checked before it is used.
- Malformed stored data never crashes startup. It is moved to the `recovery` store in IndexedDB and the user is told.
- All user text (layer names, text content, notifications) is rendered as React text or drawn on the canvas. The app has no `dangerouslySetInnerHTML`.
- Colours and font families are validated with strict patterns so they can't smuggle CSS or URLs.
- Images are accepted only as PNG, JPEG, WebP or GIF (never SVG). They are decoded with `createImageBitmap` and re-encoded on a canvas. Stored images must be base64 PNG/JPEG/WebP `data:` URLs that match their declared type, and every image layer must reference an existing asset.

- Sounds are recognised by their content, not their name, and stored as base64 audio `data:` URLs that must match an allowed type. They are decoded by the browser's audio decoder and never loaded from other sites.
- Firestore security rules allow a signed-in user to read and write only documents under `users/{their uid}`, restrict each document to known fields with size limits, and deny everything else. Anonymous requests are refused.
- Google sign-in opens Google's own window and loads one script from `apis.google.com` and one frame from the project's `firebaseapp.com` domain, only when someone uses it. Passwords go directly to Firebase Authentication; MotionStudio never stores them.
- Videos are accepted only as MP4/MOV or WebM, recognised from their bytes, and must play in the browser before they are kept. They are only ever handed to the browser's media decoders.
- Cloud copies are validated with the same Zod schema as local and imported data. A damaged cloud copy is ignored in favour of the local one.
- Share links: anyone can **get** a share by its exact id, but nobody can list shares except their owner, and only the owner can create, change or delete one (checked against the share's `ownerUid`, including for its chunks). The viewer route only accepts 20–40 character alphanumeric ids, and shared data is schema-validated before it is drawn.
- The Windows app runs the page sandboxed, with no Node.js access. Only the app's own page can call the bridge, files are limited to ones the user picked, the window can't leave the app, and web links open in the default browser.
- App updates come only from this repository's GitHub releases over HTTPS and must match the SHA-512 checksum in `latest.yml`; damaged downloads are discarded. Until the installer is code-signed, that trust rests on the GitHub account, so protect it with two-factor authentication.
- Exports are produced entirely in the browser; no project data is sent anywhere to render video.

## Current limitations

- My brand is kept on one device and doesn't sync. It uses the fonts in the list; your own font files can't be added.
- The cut-out brush works on photos, not on video.
- Problem reports have no inbox in the app; read them in the Firebase console under `reports`. The rules in `firestore.rules` must be published there before reports can be sent.
- One scene per project in the UI. The data model already supports several.
- Text can be typed out but its wording can't change over time, and colour keyframes need a plain fill colour.
- Snapping works when dragging a single object, not a multi-selection or while resizing.
- The clipboard is in-app only, not shared with other apps. Groups can't be nested.
- Signed out, projects live only on this device, and clearing the browser's site data deletes them. Use **Projects → Export project file** for backups.
- Browsers that block IndexedDB fall back to `localStorage` (about 5 MB); the app says so.
- Projects over 9 MB save on the device but can't sync or be shared, because Firestore limits the size of one write.
- The Windows app has no Google sign-in, because Google blocks it inside apps. Google users can set a password with **Forgot password?** and use that.
- Conflicting versions are kept or replaced whole; there is no merging of individual layers.
- If you delete a project while another device still has a copy of it, that device's next save can bring it back.
- Cloud projects you open are also cached in the browser, and that copy stays after you sign out. On a shared computer, delete the projects from the Projects menu after signing out.
- Deleting an account leaves the copies saved in this browser.
- Firestore's free tier allows 1 GiB of stored data and 20,000 writes a day. Each autosave writes a few documents.
- MP4 export needs a browser with WebCodecs video encoding (current Chrome or Edge is best). The dialog says so when a size can't be encoded. There is no WebM option.
- 8K depends on the computer's encoder and is slow: about 0.4 s per frame on the development PC. It normally uses VP9, H.265 or AV1, which some players can't open. Imported images are stored at up to 2048 px, so they look softer at 8K than shapes and text.
- Projects over about 9 MB don't sync or share. How much a browser stores for the website depends on free disk space; the Windows app also saves projects as files. GIF and Lottie have no sound, and Lottie leaves out videos and shadows.
- Automatic captions can mishear words, especially over loud music, and need one download. Changing the speed of a video changes the pitch of its sound. Lottie files leave out gradients, colour changes and cropping.
- Automatic background removal is made for people; other things need the pencil, or a plain background and Green screen. The pencil's line can drift where someone moves fast or has the colours of the background, and needs corrections there. It handles 60 seconds of video at a time, at up to 1280 pixels, and needs a browser that can save VP9 (Chrome, Edge or the Windows app). Auto edit doesn't look at what is in a picture, so check how faces are framed.
- **For videos** searches the Internet Archive. Licence details come from uploaders. Check permissions before publishing. **Worldwide** searches Apple's song metadata. Playback uses the creator’s files and project audio. It doesn't import streams, previews or artwork. To include a commercial track, the creator must import a file they have permission to use. Availability varies by storefront.
- GIF uses a separate 256-colour palette per frame without dithering, so smooth gradients and photos band.
- Projects with the newer shapes can't be opened by Windows app 0.5.0 or older; update the app first.
- Lottie: text uses the font by name, so players need that font installed (the dialog warns). Corner radius on animated-size rectangles is fixed, and the Lottie file is not re-imported into MotionStudio.
- A share link is a snapshot: later edits are not visible until you press **Update to current version**. Each project has one link at a time.

## Roadmap

- **Milestone 2: Animation** (done). Keyframe creation and editing, easing, image layers, copy/paste/duplicate, snapping.
- **Milestone 2.5: Polish** (done). Centre rotation, grouping, box selection, colour keyframes, easing curves, onion skin, presets. Projects in IndexedDB instead of `localStorage`.
- **Milestone 3: Cloud** (done). Firebase email/password accounts, cloud project sync through Firestore, owner-only security rules.
- **Milestone 3.5: Cloud polish** (done). Conflict detection, project and account deletion, email verification. Google sign-in.
- **Milestone 4: Export and sharing** (done). MP4 (H.264) and GIF export in a worker, Lottie JSON export, read-only share links with owner revoke.
- **Milestone 4.5: Export polish.** Audio tracks and 8K (done). Still open: WebM, dithered GIFs, PNG sequence, share-link previews (thumbnails).
- **Milestone 5: Desktop** (done). An Electron app for Windows with an installer and direct access to project files.
- **Milestone 5.5: Desktop polish.** Automatic updates (done). Still open: code signing, Google sign-in through the default browser.
- **Milestone 6: Sound and ready-made effects** (done). Sound library and import, text styles, transitions, stickers, clip timing, splitting.
- **Milestone 7: Video editing** (done). Projects of any size, speed, colour, cropping, gradients, timeline zoom with thumbnails, beat markers, automatic captions.
- **Milestone 8: Creator tools** (done). Auto edit, other sizes, moving captions, background removal, green screen and templates for celebrations and small businesses.
- **Milestone 9: Season pack and creator identity** (done). New Year and Christmas templates, one-tap effects, problem reports, cut-out brush, voice recording, songs by occasion, My brand.

## Motion AI

Open **Motion AI** from the editor toolbar. The assistant offers guided previews on the device. Typed questions and editing requests use OpenRouter automatically on signed-in web sessions or a configured development server. Quick choices, offline requests and basic commands work without a connection. For a single title you can also share up to 500 characters of its wording for one request. Each request carries what was typed, the last six messages, and the times and settings of the items on the timeline under short labels such as v1. Media, file names and layer names stay on the device. The panel keeps up to 24 recent entries per project in memory during this session. Clear removes those entries.

It can cut, trim, remove, split, change speed, close gaps, add and time titles, blend clips, fill the picture, and change looks, movement and sound. Nothing has to be selected first: it works out which item is meant.

Try “cut the first 3 seconds”, “the music is too loud” or “Cut it evenly into three clips”. Motion AI divides the selected duration into 2 to 12 parts, keeping every frame. Tap a clip in the preview to check its start.

Select a title and try “Make it elegant, gold, slightly larger and animate it smoothly”. Compare Before and After, play the preview, uncheck unwanted changes, then apply or discard. Applying creates one undo step. Drafts never enter project storage. Changing the project during review invalidates the draft.

### Local testing

1. Put OPENROUTER_API_KEY in the ignored .env.local at the repository root. Never use a VITE_ prefix for this secret.
2. Optionally set OPENROUTER_MODEL to an OpenRouter model supporting strict JSON schema. The default is openai/gpt-4.1-mini.
3. Run npm run dev and use the localhost address. The local adapter only accepts same-origin HTTP requests on loopback, with 30 calls per server process. Restart after changing .env.local. The Windows desktop build supports on-device editing and suggestions.

### Cloudflare Pages

Build with npm run build. Deploy from the repository root so Pages also compiles functions/api/motion.ts. The static dist directory alone cannot serve the cloud API.

* Add OPENROUTER_API_KEY as an encrypted Pages secret. Configure FIREBASE_API_KEY with the web API key of the Firebase project used by the app. Set MOTION_AI_USERS to a comma-separated allowlist of Firebase user IDs or verified email invitations such as email:editor@example.com. OPENROUTER_MODEL is optional.
* Create a D1 database, run server/usage.sql on it, and bind it as MOTION_AI_USAGE. Keep preview and production credentials and bindings separate. If deploying via a Wrangler configuration file, add the environment-specific D1 binding there.
* Set a spending limit on the OpenRouter key. Each allowlisted user has 30 attempts per UTC day, including unsuccessful provider calls. The server stores one counter per user. Missing configuration disables cloud requests.
* After deployment, sign in with an allowed account and try a sample layer. Check a request from a signed-out session is denied. Rotate any previously shared development credentials before enabling production.

## Send to TikTok

The button stays hidden until the website has TikTok's keys. In the Cloudflare Pages project, under Settings > Variables and Secrets, set:

- `TIKTOK_CLIENT_KEY`: the client key of the app (or its Sandbox) at developers.tiktok.com.
- `TIKTOK_CLIENT_SECRET`: its client secret, stored as an encrypted secret. Never commit it or give it a `VITE_` prefix.
- `TIKTOK_PUBLIC`: kept in `wrangler.toml`, not the dashboard. Set to `yes` only after TikTok has approved the app. Before that, only people who open the site with `?tiktok=test` once see the button, and TikTok lets only the Sandbox's target users connect.
- `TIKTOK_DIRECT`: also in `wrangler.toml`. Set to `yes` only after TikTok has approved the scope `video.publish`; asking for it earlier makes connecting fail. People can then write the caption, choose who sees the video and post it without leaving MotionStudio. Without it, videos arrive as drafts.
- `TIKTOK_TEST_CLIENT_KEY` and `TIKTOK_TEST_CLIENT_SECRET` (optional): the Sandbox's keys, the second one as an encrypted secret. With them, the Sandbox's target users can try direct posting at `/?tiktok=post`. Everyone else keeps the normal keys.

The app at TikTok needs Login Kit and Content Posting API, the scopes `user.info.basic` and `video.upload`, and the redirect address `https://motionstudioapp.com/api/tiktok/callback`. Register `https://www.motionstudioapp.com/api/tiktok/callback` too if serving both hosts. The callback must match the host that set the login cookie. Locally the button is hidden, since the server part only runs on Cloudflare.

## Worldwide music and design links

Open Audio → Music. **For videos** can browse releases by date or popularity without a search term. In **Worldwide**, choose a country or tap **Liberia**, then search for an artist or song. A country chart reflects listeners in that market. It can include artists from anywhere. The artist shortcuts are searches. Choose songs opens local files for preview while Worldwide is open. Select a result to see recent releases or choose a file for that song. Files named Artist - Title can match a listing automatically. Play, pause or seek in the player, then use Add to video to insert the recording at the playhead. Only audio on the timeline is mixed into the MP4. Before a TikTok draft or direct post, the app checks the exported audio track and offers a preview of that exact file. The selected file keeps its own name and receives no automatic music licence or attribution.

- Apple search and artist lookup go directly to the iTunes Search API. Charts use the same-origin Cloudflare Pages function in `functions/api/music-chart.ts`. Deploy from the project root so the function and the updated security headers ship together. Vite dev and preview provide the same endpoint. Windows builds offer search without the web-only chart.
- Projects started from the gallery or Auto edit record the original design ID. Watch links for those projects show a button over the player. The button opens the original gallery preview at `/template/<id>` or selects the style at `/style/<id>`. A template link contains no owner media or edits. The original watch page still shows the shared video. Projects made before this change have no design ID. To share a custom layout, use Share → Use as a template and review the media settings.
- The MP4 export dialog and TikTok completion screen offer a separate link to copy. The video, caption and API payload are unchanged. TikTok's public Direct Post API does not document organic video template buttons. A TikTok-native integration depends on their confirmation, technical specifications and approval.
