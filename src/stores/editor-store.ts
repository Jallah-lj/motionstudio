import { create } from 'zustand'
import { createId } from '../utils/id'

export type ToolId = 'select' | 'rectangle' | 'circle' | 'text'

export type LibraryTab = 'music' | 'effects' | 'text' | 'shapes' | 'decor' | 'transitions' | 'stickers' | 'brand'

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
  /** Plays without sound, so a microphone doesn't record the video's own. */
  silentPlayback: boolean
  /** Preview hides editing chrome (selection, handles) and plays the scene. */
  isPreviewing: boolean
  rightPanelOpen: boolean
  /** Start screen with templates and recent projects. */
  welcomeOpen: boolean
  /** A tool that works on or makes a whole project. */
  projectDialog: 'auto-edit' | 'resize' | 'install' | 'report' | null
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
  startPreview: () => void
  stopPreview: () => void
  toggleRightPanel: () => void
  setWelcomeOpen: (open: boolean) => void
  setProjectDialog: (dialog: EditorStoreState['projectDialog']) => void
  setLibraryOpen: (open: boolean) => void
  /** Opens the library, or changes its section when it is open. */
  openLibrary: (tab: LibraryTab) => void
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
  silentPlayback: false,
  isPreviewing: false,
  // On narrow screens the inspector overlays the canvas, so it starts closed there.
  rightPanelOpen: typeof window === 'undefined' || window.innerWidth > 900,
  welcomeOpen: false,
  projectDialog: null,
  libraryOpen: false,
  libraryTab: 'music',
  notifications: [],
  textFocusRequest: 0,
  textSheetOpen: false,
  timelineScale: 8,

  setTool: (tool) => set({ activeTool: tool }),
  setFrame: (frame, durationFrames) =>
    set({ currentFrame: Math.min(Math.max(0, Math.round(frame)), Math.max(0, durationFrames - 1)) }),
  setPlaying: (playing) => set((state) => ({ isPlaying: playing, isPreviewing: playing ? state.isPreviewing : false })),
  togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying, isPreviewing: state.isPlaying ? false : state.isPreviewing })),
  startPreview: () => set({ isPreviewing: true, isPlaying: true, activeTool: 'select' }),
  stopPreview: () => set({ isPreviewing: false, isPlaying: false }),
  toggleRightPanel: () => set((state) => ({ rightPanelOpen: !state.rightPanelOpen })),
  setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
  setProjectDialog: (projectDialog) => set({ projectDialog }),
  setLibraryOpen: (libraryOpen) => set({ libraryOpen, libraryTab: 'music' }),
  openLibrary: (libraryTab) => set({ libraryOpen: true, libraryTab }),
  setTimelineScale: (timelineScale) => set({ timelineScale }),
  requestTextFocus: () => set((state) => ({ textFocusRequest: state.textFocusRequest + 1 })),
  setTextSheetOpen: (textSheetOpen) => set({ textSheetOpen }),
  notify: (kind, message) => {
    const id = createId()
    set((state) => ({ notifications: [...state.notifications.slice(-3), { id, kind, message }] }))
    return id
  },
  dismissNotification: (id) => set((state) => ({ notifications: state.notifications.filter((item) => item.id !== id) })),
}))
