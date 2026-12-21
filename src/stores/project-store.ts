import { create } from 'zustand'
import {
  addLayer as addLayerOp,
  moveLayer as moveLayerOp,
  moveLayerToIndex as moveLayerToIndexOp,
  nextLayerName,
  removeLayers as removeLayersOp,
  updateLayer as updateLayerOp,
  updateLayers as updateLayersOp,
} from '../engine/layer-operations'
import type { LayerMove } from '../engine/layer-operations'
import { createLayer, createProject } from '../engine/project-factory'
import type { CreateProjectOptions } from '../engine/project-factory'
import { LIMITS } from '../engine/types'
import type { Layer, LayerPatch, LayerType, Project, Scene } from '../engine/types'
import { clamp } from '../utils/math'

/**
 * Project store: the document (project → scenes → layers), its undo history
 * and save status. Layer mutations live here because layers are part of the
 * document; selection, viewport and UI state live in their own stores.
 *
 * Every document change goes through `commit`, which applies a pure engine
 * operation, records history and bumps `revision` (watched by autosave).
 */

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'

const HISTORY_LIMIT = 100
/** Edits with the same coalesce key within this window merge into one undo step. */
const COALESCE_WINDOW_MS = 1000

interface CommitOptions {
  /** Merge consecutive edits (e.g. typing in a field) into one undo step. */
  coalesceKey?: string
  /** Derived updates (e.g. text auto-height) fold into the previous undo step. */
  mergeWithPrevious?: boolean
}

export interface ProjectStoreState {
  project: Project
  activeSceneId: string
  /** Increments on every document change; persistence listens to this. */
  revision: number
  saveStatus: SaveStatus
  lastSavedAt: string | null
  saveError: string | null
  past: Project[]
  future: Project[]
  lastCoalesceKey: string | null
  lastCommitAt: number

  // ---- Project slice ----
  loadProject: (project: Project, options?: { saved?: boolean }) => void
  newProject: (options?: CreateProjectOptions) => Project
  renameProject: (name: string) => void
  updateProjectSettings: (settings: Partial<Pick<Project, 'width' | 'height' | 'fps'>>) => void
  updateActiveScene: (patch: Partial<Pick<Scene, 'name' | 'durationFrames' | 'background'>>) => void

  // ---- Layer slice ----
  addLayer: (type: LayerType, bounds: { x: number; y: number; width?: number; height?: number }) => Layer
  removeLayers: (ids: readonly string[]) => void
  updateLayer: (id: string, patch: LayerPatch, options?: CommitOptions) => void
  updateLayers: (patches: ReadonlyMap<string, LayerPatch>) => void
  moveLayer: (id: string, move: LayerMove) => void
  moveLayerToIndex: (id: string, index: number) => void

  // ---- History slice ----
  undo: () => void
  redo: () => void

  // ---- Persistence status ----
  markSaving: () => void
  markSaved: (savedAt: string, savedRevision: number) => void
  markSaveError: (message: string) => void
}

function getActiveScene(project: Project, activeSceneId: string): Scene {
  return project.scenes.find((scene) => scene.id === activeSceneId) ?? project.scenes[0]
}

function replaceScene(project: Project, sceneId: string, update: (scene: Scene) => Scene): Project {
  let changed = false
  const scenes = project.scenes.map((scene) => {
    if (scene.id !== sceneId) return scene
    const next = update(scene)
    if (next !== scene) changed = true
    return next
  })
  return changed ? { ...project, scenes } : project
}

const initialProject = createProject()

export const useProjectStore = create<ProjectStoreState>()((set, get) => {
  /** Applies a pure transformation to the project and records history. No-ops are ignored. */
  function commit(transform: (project: Project) => Project, options: CommitOptions = {}): void {
    const state = get()
    const next = transform(state.project)
    if (next === state.project) return
    const now = Date.now()
    const coalesce =
      options.mergeWithPrevious === true ||
      (options.coalesceKey !== undefined &&
        options.coalesceKey === state.lastCoalesceKey &&
        now - state.lastCommitAt < COALESCE_WINDOW_MS)
    set({
      project: { ...next, updatedAt: new Date(now).toISOString() },
      past: coalesce ? state.past : [...state.past, state.project].slice(-HISTORY_LIMIT),
      future: [],
      revision: state.revision + 1,
      saveStatus: 'unsaved',
      lastCoalesceKey: options.mergeWithPrevious ? state.lastCoalesceKey : (options.coalesceKey ?? null),
      lastCommitAt: options.mergeWithPrevious ? state.lastCommitAt : now,
    })
  }

  function commitLayers(transform: (layers: Layer[]) => Layer[], options?: CommitOptions): void {
    const { activeSceneId } = get()
    commit(
      (project) =>
        replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
          const layers = transform(scene.layers)
          return layers === scene.layers ? scene : { ...scene, layers }
        }),
      options,
    )
  }

  function restore(project: Project, past: Project[], future: Project[]): void {
    const { activeSceneId, revision } = get()
    set({
      project,
      past,
      future,
      activeSceneId: project.scenes.some((scene) => scene.id === activeSceneId) ? activeSceneId : project.scenes[0].id,
      revision: revision + 1,
      saveStatus: 'unsaved',
      lastCoalesceKey: null,
    })
  }

  return {
    project: initialProject,
    activeSceneId: initialProject.scenes[0].id,
    revision: 0,
    saveStatus: 'saved',
    lastSavedAt: null,
    saveError: null,
    past: [],
    future: [],
    lastCoalesceKey: null,
    lastCommitAt: 0,

    loadProject: (project, options = {}) => {
      set((state) => ({
        project,
        activeSceneId: project.scenes[0].id,
        past: [],
        future: [],
        lastCoalesceKey: null,
        revision: state.revision + 1,
        saveStatus: options.saved ? 'saved' : 'unsaved',
        lastSavedAt: options.saved ? project.updatedAt : null,
        saveError: null,
      }))
    },

    newProject: (options) => {
      const project = createProject(options)
      get().loadProject(project)
      return project
    },

    renameProject: (name) => {
      const trimmed = name.trim().slice(0, LIMITS.nameLength)
      if (!trimmed) return
      commit((project) => (project.name === trimmed ? project : { ...project, name: trimmed }))
    },

    updateProjectSettings: (settings) => {
      commit((project) => {
        const width = settings.width === undefined ? project.width : Math.round(clamp(settings.width, LIMITS.minCanvasSize, LIMITS.maxCanvasSize))
        const height = settings.height === undefined ? project.height : Math.round(clamp(settings.height, LIMITS.minCanvasSize, LIMITS.maxCanvasSize))
        const fps = settings.fps === undefined ? project.fps : Math.round(clamp(settings.fps, LIMITS.minFps, LIMITS.maxFps))
        if (width === project.width && height === project.height && fps === project.fps) return project
        return { ...project, width, height, fps }
      })
    },

    updateActiveScene: (patch) => {
      const { activeSceneId } = get()
      commit((project) =>
        replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
          const next: Scene = { ...scene }
          if (patch.name !== undefined && patch.name.trim()) next.name = patch.name.trim().slice(0, LIMITS.nameLength)
          if (patch.durationFrames !== undefined) {
            next.durationFrames = Math.round(clamp(patch.durationFrames, 1, LIMITS.maxDurationFrames))
          }
          if (patch.background !== undefined && /^#[0-9a-fA-F]{6}$/.test(patch.background)) {
            next.background = patch.background.toLowerCase()
          }
          const changed = next.name !== scene.name || next.durationFrames !== scene.durationFrames || next.background !== scene.background
          return changed ? next : scene
        }),
      )
    },

    addLayer: (type, bounds) => {
      const { project, activeSceneId } = get()
      const scene = getActiveScene(project, activeSceneId)
      if (scene.layers.length >= LIMITS.layersPerScene) {
        throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
      }
      const layer = createLayer(type, { name: nextLayerName(scene.layers, type), ...bounds })
      commitLayers((layers) => addLayerOp(layers, layer))
      return selectLayers(get()).find((candidate) => candidate.id === layer.id) ?? layer
    },

    removeLayers: (ids) => commitLayers((layers) => (ids.length === 0 ? layers : removeLayersOp(layers, ids))),
    updateLayer: (id, patch, options) => commitLayers((layers) => updateLayerOp(layers, id, patch), options),
    updateLayers: (patches) => commitLayers((layers) => updateLayersOp(layers, patches)),
    moveLayer: (id, move) => commitLayers((layers) => moveLayerOp(layers, id, move)),
    moveLayerToIndex: (id, index) => commitLayers((layers) => moveLayerToIndexOp(layers, id, index)),

    undo: () => {
      const { past, future, project } = get()
      const previous = past[past.length - 1]
      if (!previous) return
      restore(previous, past.slice(0, -1), [project, ...future].slice(0, HISTORY_LIMIT))
    },

    redo: () => {
      const { past, future, project } = get()
      const [next, ...rest] = future
      if (!next) return
      restore(next, [...past, project].slice(-HISTORY_LIMIT), rest)
    },

    markSaving: () => set({ saveStatus: 'saving' }),
    markSaved: (savedAt, savedRevision) =>
      set((state) => ({
        lastSavedAt: savedAt,
        saveError: null,
        // If edits happened while saving, the document is still dirty.
        saveStatus: state.revision === savedRevision ? 'saved' : 'unsaved',
      })),
    markSaveError: (message) => set({ saveStatus: 'error', saveError: message }),
  }
})

// ---- Selectors (stable, usable with useProjectStore(selector)) ----

export function selectActiveScene(state: Pick<ProjectStoreState, 'project' | 'activeSceneId'>): Scene {
  return getActiveScene(state.project, state.activeSceneId)
}

export function selectLayers(state: Pick<ProjectStoreState, 'project' | 'activeSceneId'>): Layer[] {
  return selectActiveScene(state).layers
}

export const selectCanUndo = (state: ProjectStoreState): boolean => state.past.length > 0
export const selectCanRedo = (state: ProjectStoreState): boolean => state.future.length > 0
