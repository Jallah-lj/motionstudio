import { create } from 'zustand'

/** What is being drawn or pointed out on the canvas, besides the objects themselves. */
export type StageTool =
  | { kind: 'path' | 'mask'; layerId: string }
  /** Framing the thing that a layer (or a video's own mask) should follow. The box is in canvas pixels. */
  | { kind: 'track'; layerId: string; videoId: string; box: { x: number; y: number; width: number; height: number }; follow: 'layer' | 'mask' | 'spot'; spotId?: string; size: boolean; progress: number | null }

interface StageState {
  tool: StageTool | null
  setTool: (tool: StageTool | null) => void
  changeTrack: (change: Partial<Extract<StageTool, { kind: 'track' }>>) => void
  /** The retouched place whose handles are on the canvas. */
  spotId: string | null
  setSpot: (id: string | null) => void
  /** The selected layer's mask has handles on the canvas instead of the layer itself. */
  editingMask: boolean
  setEditingMask: (editing: boolean) => void
}

export const useStageStore = create<StageState>()((set) => ({
  tool: null,
  setTool: (tool) => set({ tool }),
  changeTrack: (change) => set(({ tool }) => (tool?.kind === 'track' ? { tool: { ...tool, ...change } } : {})),
  spotId: null,
  setSpot: (spotId) => set({ spotId }),
  editingMask: true,
  setEditingMask: (editingMask) => set({ editingMask }),
}))
