import { create } from 'zustand'
import type { SafeZoneId } from '../engine/safe-zones'
import { clamp } from '../utils/math'
import { computeFitScale, MAX_ZOOM, MIN_ZOOM, panForZoomAtPoint } from '../utils/viewport'
import type { Point, Size } from '../utils/viewport'

/** Viewport state of the canvas editor: zoom, pan and the size of the drawing area. */
export interface CanvasStoreState {
  viewport: Size
  /** When true the zoom tracks the viewport so the whole canvas is visible. */
  fitMode: boolean
  zoom: number
  pan: Point
  /** Snap dragged objects to the canvas and other objects. */
  snapEnabled: boolean
  toggleSnap: () => void
  /** Show faint copies of animated objects around the playhead. */
  onionSkin: boolean
  toggleOnionSkin: () => void
  /** Shows what a phone app covers. */
  safeZone: SafeZoneId | null
  setSafeZone: (safeZone: SafeZoneId | null) => void
  /** Lines at a third and two thirds. */
  thirds: boolean
  toggleThirds: () => void
  /** The way the selected object takes, with its points. */
  paths: boolean
  togglePaths: () => void
  /** Rulers, and the lines pulled out of them. */
  rulers: boolean
  toggleRulers: () => void
  /** The layer that is shown without its light and colours for a moment, to compare. */
  uncoloured: string | null
  setUncoloured: (layerId: string | null) => void
  setViewport: (size: Size) => void
  /** Sets an absolute zoom; `anchor` (screen point) stays fixed, defaults to the viewport centre. */
  setZoom: (zoom: number, canvas: Size, anchor?: Point) => void
  zoomBy: (factor: number, canvas: Size, anchor?: Point) => void
  fitToScreen: () => void
  panBy: (delta: Point) => void
}

/** The scale actually used for rendering. */
export function getEffectiveScale(state: Pick<CanvasStoreState, 'fitMode' | 'zoom' | 'viewport'>, canvas: Size): number {
  return state.fitMode ? computeFitScale(state.viewport, canvas) : state.zoom
}

export const useCanvasStore = create<CanvasStoreState>()((set, get) => ({
  viewport: { width: 800, height: 600 },
  fitMode: true,
  zoom: 1,
  pan: { x: 0, y: 0 },
  snapEnabled: true,
  toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
  onionSkin: false,
  toggleOnionSkin: () => set((state) => ({ onionSkin: !state.onionSkin })),
  safeZone: null,
  setSafeZone: (safeZone) => set({ safeZone }),
  thirds: false,
  toggleThirds: () => set((state) => ({ thirds: !state.thirds })),
  paths: true,
  togglePaths: () => set((state) => ({ paths: !state.paths })),
  rulers: false,
  toggleRulers: () => set((state) => ({ rulers: !state.rulers })),
  uncoloured: null,
  setUncoloured: (uncoloured) => set({ uncoloured }),
  setViewport: (size) =>
    set((state) =>
      state.viewport.width === size.width && state.viewport.height === size.height ? state : { viewport: size },
    ),
  setZoom: (zoom, canvas, anchor) => {
    const state = get()
    const oldScale = getEffectiveScale(state, canvas)
    const newScale = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
    const point = anchor ?? { x: state.viewport.width / 2, y: state.viewport.height / 2 }
    set({
      fitMode: false,
      zoom: newScale,
      pan: panForZoomAtPoint(state.viewport, canvas, state.pan, oldScale, newScale, point),
    })
  },
  zoomBy: (factor, canvas, anchor) => {
    const state = get()
    state.setZoom(getEffectiveScale(state, canvas) * factor, canvas, anchor)
  },
  fitToScreen: () => set({ fitMode: true, pan: { x: 0, y: 0 } }),
  panBy: (delta) => set((state) => ({ pan: { x: state.pan.x + delta.x, y: state.pan.y + delta.y } })),
}))
