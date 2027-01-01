import type { Scene } from '../engine/types'
import { useSectionStore } from './section-store'
import { create } from 'zustand'
import { sanitizePlaybackSpeed } from '../engine/slow-motion'
import { createId } from '../utils/id'

export type ToolId = 'select' | 'rectangle' | 'circle' | 'text'

export type LibraryTab = 'media' | 'music' | 'effects' | 'voice' | 'text' | 'titles' | 'graphics' | 'shots' | 'finish' | 'captions' | 'shapes' | 'pro-effects' | 'decor' | 'transitions' | 'stickers' | 'brand'

export type NotificationKind = 'info' | 'success' | 'error'
export interface EditorNotification {
  id: string
  kind: NotificationKind
  message: string
}

/** Transient editor UI state: never persisted with the project. */
export interface EditorStoreState {
  activeTool: ToolId
  currentFrame: number
  isPlaying: boolean
  /** 1 is normal; below 1 the scene plays in slow motion. A way of playing, never part of the project. */
  playbackSpeed: number
  /** Slow motion shows pictures between two frames; this is where it is. Only means something while it lies within `currentFrame`. */
  exactFrame: number | null
  /** Plays only this part once, then puts the playhead at `back`. */
  playPart: { to: number; back: number } | null
  /** Plays without sound, so a microphone doesn't record the video's own. */
  silentPlayback: boolean
  /** Preview hides editing chrome (selection, handles) and plays the scene. */
  isPreviewing: boolean
  motionOpen: boolean
  motionPreview: { original: Scene; draft: Scene; after: boolean } | null
  toggleMotion: () => void
  rightPanelOpen: boolean
  /** Start screen with templates and recent projects. */
  welcomeOpen: boolean
  /** A tool that works on or makes a whole project. */
  projectDialog: 'auto-edit' | 'production' | 'script' | 'record' | 'resize' | 'install' | 'settings' | 'report' | null
  /** Sounds, text styles, stickers and transitions to add. */
  libraryOpen: boolean
  libraryTab: LibraryTab
  notifications: EditorNotification[]
  /** Zoom of the timeline: pixels per frame. */
  timelineScale: number
  /** Incremented to ask the properties panel to focus the text field. */
  textFocusRequest: number
  /** The text field for small screens. */
  textSheetOpen: boolean

  setTool: (tool: ToolId) => void
  setFrame: (frame: number, durationFrames: number) => void
  setPlaying: (playing: boolean) => void
  togglePlaying: () => void
  setPlaybackSpeed: (speed: number) => void
  /** Plays from `from` until `to` once, to show what a setting does, and leaves the playhead at `back`. */
  showPart: (from: number, to: number, back: number) => void
  startPreview: () => void
  stopPreview: () => void
  toggleRightPanel: () => void
  setWelcomeOpen: (open: boolean) => void
  setProjectDialog: (dialog: EditorStoreState['projectDialog']) => void
  setLibraryOpen: (open: boolean) => void
  /** Opens the library, or changes its section when it is open. */
  openLibrary: (tab: LibraryTab) => void
  /** The sound on the timeline that the next chosen song takes the place of. */
  changingSoundId: string | null
  changeSound: (id: string | null) => void
  requestTextFocus: () => void
  setTextSheetOpen: (open: boolean) => void
  setTimelineScale: (scale: number) => void
  notify: (kind: NotificationKind, message: string) => string
  dismissNotification: (id: string) => void
}

export const useEditorStore = create<EditorStoreState>()((set) => ({
  activeTool: 'select',
  currentFrame: 0,
  isPlaying: false,
  playbackSpeed: 1,
  exactFrame: null,
  playPart: null,
  silentPlayback: false,
  isPreviewing: false,
  // On narrow screens the inspector overlays the canvas, so it starts closed there.
  motionOpen: false,
  motionPreview: null,
  toggleMotion: () => set(state => ({
    motionOpen: !state.motionOpen, motionPreview: null, activeTool: 'select',
    isPlaying: false, isPreviewing: false, playPart: null,
    libraryOpen: false, changingSoundId: null,
  })),
  rightPanelOpen: typeof window === 'undefined' || window.innerWidth > 900,
  welcomeOpen: false,
  projectDialog: null,
  libraryOpen: false,
  changingSoundId: null,
  libraryTab: 'media',
  notifications: [],
  textFocusRequest: 0,
  textSheetOpen: false,
  timelineScale: 8,

  setTool: (tool) => set({ activeTool: tool }),
  setFrame: (frame, durationFrames) =>
    set((state) => ({
      currentFrame: Math.min(Math.max(0, Math.round(frame)), Math.max(0, durationFrames - 1)),
      // Going somewhere else ends a part that is being shown, which would otherwise jump back when it is over.
      ...(state.playPart ? { isPlaying: false, playPart: null, exactFrame: null } : {}),
    })),
  setPlaying: (playing) => set((state) => ({ isPlaying: playing, playPart: null, isPreviewing: playing ? state.isPreviewing : false })),
  togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying, playPart: null, isPreviewing: state.isPlaying ? false : state.isPreviewing })),
  setPlaybackSpeed: (speed) => set({ playbackSpeed: sanitizePlaybackSpeed(speed) }),
  showPart: (from, to, back) => set({ currentFrame: from, exactFrame: null, isPlaying: true, isPreviewing: false, playPart: { to, back } }),
  startPreview: () => set({ isPreviewing: true, isPlaying: true, playPart: null, activeTool: 'select' }),
  stopPreview: () => set({ isPreviewing: false, isPlaying: false, playPart: null }),
  toggleRightPanel: () => set((state) => ({ rightPanelOpen: state.motionOpen || !state.rightPanelOpen, motionOpen: false, motionPreview: null })),
  setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
  setProjectDialog: (projectDialog) => set({ projectDialog }),
  changeSound: (changingSoundId) => set({ changingSoundId, ...(changingSoundId ? { libraryOpen: true, libraryTab: 'music' as const, motionOpen: false, motionPreview: null } : {}) }),
  setLibraryOpen: (libraryOpen) => set({ libraryOpen, ...(libraryOpen ? {} : { changingSoundId: null }), ...(libraryOpen ? { motionOpen: false, motionPreview: null } : {}) }),
  openLibrary: (libraryTab) => set({ libraryOpen: true, libraryTab, changingSoundId: null, motionOpen: false, motionPreview: null }),
  setTimelineScale: (timelineScale) => set({ timelineScale }),
  requestTextFocus: () => {
    useSectionStore.getState().setPart('text', 'text')
    set((state) => ({ textFocusRequest: state.textFocusRequest + 1 }))
  },
  setTextSheetOpen: (textSheetOpen) => set({ textSheetOpen }),
  notify: (kind, message) => {
    const id = createId()
    set((state) => ({ notifications: [...state.notifications.filter((item) => item.message !== message).slice(-3), { id, kind, message }] }))
    return id
  },
  dismissNotification: (id) => set((state) => ({ notifications: state.notifications.filter((item) => item.id !== id) })),
}))

/** The scene position to draw: a whole frame, or in between while playing in slow motion. */
export function selectShownFrame({ isPlaying, exactFrame, currentFrame }: Pick<EditorStoreState, 'isPlaying' | 'exactFrame' | 'currentFrame'>): number {
  return isPlaying && exactFrame !== null && Math.floor(exactFrame) === currentFrame ? exactFrame : currentFrame
}
