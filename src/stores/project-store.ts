import { create } from 'zustand'
import { withPivot } from '../engine/geometry'
import { groupLayers as groupLayersOp, ungroupLayers as ungroupLayersOp } from '../engine/group-operations'
import { applyPreset as applyPresetOp } from '../engine/presets'
import type { PresetId } from '../engine/presets'
import type { BezierCurve } from '../utils/bezier'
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
import {
  applyAnimatedPatch,
  moveKeyframesInLayer,
  removeKeyframesFromLayer,
  setKeyframesEasingInLayer,
  toggleKeyframe as toggleKeyframeOp,
} from '../engine/keyframe-operations'
import { createImageLayer, createLayer, createProject } from '../engine/project-factory'
import type { CreateProjectOptions } from '../engine/project-factory'
import { LIMITS } from '../engine/types'
import type {
  AnimatableProperty,
  EasingName,
  ImageAsset,
  KeyframeRef,
  KeyframeTracks,
  Pivot,
  Layer,
  LayerPatch,
  Project,
  Scene,
  ShapeLayerType,
} from '../engine/types'
import { createId } from '../utils/id'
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

export interface LayerBounds {
  x: number
  y: number
  width?: number
  height?: number
}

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
  addLayer: (type: ShapeLayerType, bounds: LayerBounds) => Layer
  addImageLayer: (asset: ImageAsset, bounds: LayerBounds) => Layer
  /** Inserts copies of `layers` (fresh ids) above the current layers; returns the new ids. */
  insertLayerCopies: (layers: readonly Layer[], assets: readonly ImageAsset[], offset: number) => string[]
  removeLayers: (ids: readonly string[]) => void
  /** Static edit: always changes the base value, ignoring animation. */
  updateLayer: (id: string, patch: LayerPatch, options?: CommitOptions) => void
  updateLayers: (patches: ReadonlyMap<string, LayerPatch>) => void
  /** User edit at the playhead: animated properties are keyframed at `frame`. */
  editLayers: (patches: ReadonlyMap<string, LayerPatch>, frame: number, options?: CommitOptions) => void
  moveLayer: (id: string, move: LayerMove) => void
  moveLayerToIndex: (id: string, index: number) => void
  groupLayers: (ids: readonly string[]) => void
  ungroupLayers: (ids: readonly string[]) => void

  // ---- Keyframe slice ----
  toggleKeyframe: (layerId: string, property: AnimatableProperty, frame: number) => void
  removeKeyframes: (refs: readonly KeyframeRef[], frame: number) => void
  moveKeyframes: (refs: readonly KeyframeRef[], deltaFrames: number) => void
  setKeyframesEasing: (refs: readonly KeyframeRef[], easing: EasingName, bezier?: BezierCurve, options?: CommitOptions) => void
  /** Changes the rotation point without moving the object at `frame`. */
  setPivot: (id: string, pivot: Pivot, frame: number) => void
  /** Adds a ready-made animation starting at `frame`. */
  applyPreset: (layerIds: readonly string[], preset: PresetId, frame: number) => void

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

/** Drops assets no layer references any more, so deleted images free their storage. */
function pruneAssets(project: Project): Project {
  if (project.assets.length === 0) return project
  const used = new Set<string>()
  for (const scene of project.scenes) for (const layer of scene.layers) if (layer.type === 'image') used.add(layer.assetId)
  const assets = project.assets.filter((asset) => used.has(asset.id))
  return assets.length === project.assets.length ? project : { ...project, assets }
}

function groupRefsByLayer(refs: readonly KeyframeRef[]): Map<string, KeyframeRef[]> {
  const byLayer = new Map<string, KeyframeRef[]>()
  for (const ref of refs) byLayer.set(ref.layerId, [...(byLayer.get(ref.layerId) ?? []), ref])
  return byLayer
}

/** Deep-copies a layer with new layer and keyframe ids. */
function cloneLayerWithNewIds(layer: Layer, offset: number, groupId: string | null): Layer {
  const tracks: KeyframeTracks = Object.fromEntries(
    Object.entries(layer.animation.tracks).map(([property, track]) => [
      property,
      track?.map((key) => ({ ...key, id: createId() })),
    ]),
  )
  // Position keyframes override x/y, so they are offset too.
  for (const property of ['x', 'y'] as const) {
    tracks[property] = tracks[property]?.map((key) => ({ ...key, value: key.value + offset }))
    if (!tracks[property]) delete tracks[property]
  }
  return { ...layer, id: createId(), groupId, x: layer.x + offset, y: layer.y + offset, animation: { tracks } }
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
    // Sync compares versions by this stamp, so it must grow with every edit,
    // even within one millisecond or when this device's clock is behind.
    const version = Math.max(now, (Date.parse(state.project.updatedAt) || 0) + 1)
    set({
      project: { ...next, updatedAt: new Date(version).toISOString() },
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

  /** Applies `transform` to the listed layers of the active scene. */
  function commitPerLayer(
    layerIds: Iterable<string>,
    transform: (layer: Layer, scene: Scene) => Layer,
    options?: CommitOptions,
  ): void {
    const ids = new Set(layerIds)
    if (ids.size === 0) return
    const { activeSceneId } = get()
    commit(
      (project) =>
        replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
          let changed = false
          const layers = scene.layers.map((layer) => {
            if (!ids.has(layer.id)) return layer
            const next = transform(layer, scene)
            if (next !== layer) changed = true
            return next
          })
          return changed ? { ...scene, layers } : scene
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

    addImageLayer: (asset, bounds) => {
      const { project, activeSceneId } = get()
      const scene = getActiveScene(project, activeSceneId)
      if (scene.layers.length >= LIMITS.layersPerScene) {
        throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
      }
      const hasAsset = project.assets.some((existing) => existing.id === asset.id)
      if (!hasAsset && project.assets.length >= LIMITS.assetsPerProject) {
        throw new Error(`A project can contain at most ${LIMITS.assetsPerProject} images.`)
      }
      const layer = createImageLayer(asset, { name: asset.name || nextLayerName(scene.layers, 'image'), ...bounds })
      commit((current) => {
        const withAsset = hasAsset ? current : { ...current, assets: [...current.assets, asset] }
        return replaceScene(withAsset, getActiveScene(withAsset, activeSceneId).id, (target) => ({
          ...target,
          layers: addLayerOp(target.layers, layer),
        }))
      })
      return selectLayers(get()).find((candidate) => candidate.id === layer.id) ?? layer
    },

    insertLayerCopies: (layers, assets, offset) => {
      if (layers.length === 0) return []
      const { project, activeSceneId } = get()
      const scene = getActiveScene(project, activeSceneId)
      if (scene.layers.length + layers.length > LIMITS.layersPerScene) {
        throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
      }
      // Keep stacking order of the copies, placing them above everything else.
      // Copied groups become new groups, separate from the originals.
      const groupIds = new Map<string, string>()
      const copyGroup = (id: string | null) => {
        if (!id || layers.filter((layer) => layer.groupId === id).length < 2) return null
        if (!groupIds.has(id)) groupIds.set(id, createId())
        return groupIds.get(id)!
      }
      const copies = [...layers].sort((a, b) => a.zIndex - b.zIndex).map((layer) => cloneLayerWithNewIds(layer, offset, copyGroup(layer.groupId)))
      const knownAssets = new Set(project.assets.map((asset) => asset.id))
      const neededAssetIds = new Set(copies.flatMap((layer) => (layer.type === 'image' ? [layer.assetId] : [])))
      const newAssets = assets.filter((asset) => neededAssetIds.has(asset.id) && !knownAssets.has(asset.id))
      const missing = [...neededAssetIds].some((assetId) => !knownAssets.has(assetId) && !newAssets.some((a) => a.id === assetId))
      if (missing) throw new Error('The copied images are no longer available.')
      if (project.assets.length + newAssets.length > LIMITS.assetsPerProject) {
        throw new Error(`A project can contain at most ${LIMITS.assetsPerProject} images.`)
      }
      commit((current) => {
        const withAssets = newAssets.length > 0 ? { ...current, assets: [...current.assets, ...newAssets] } : current
        return replaceScene(withAssets, getActiveScene(withAssets, activeSceneId).id, (target) => ({
          ...target,
          layers: copies.reduce((acc, copy) => addLayerOp(acc, copy), target.layers),
        }))
      })
      return copies.map((copy) => copy.id)
    },

    removeLayers: (ids) => {
      if (ids.length === 0) return
      const { activeSceneId } = get()
      commit((project) =>
        pruneAssets(
          replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
            const layers = removeLayersOp(scene.layers, ids)
            return layers.length === scene.layers.length ? scene : { ...scene, layers }
          }),
        ),
      )
    },

    editLayers: (patches, frame, options) =>
      commitPerLayer(patches.keys(), (layer) => applyAnimatedPatch(layer, patches.get(layer.id) ?? {}, frame), options),

    toggleKeyframe: (layerId, property, frame) =>
      commitPerLayer([layerId], (layer) => toggleKeyframeOp(layer, property, frame)),

    removeKeyframes: (refs, frame) => {
      const byLayer = groupRefsByLayer(refs)
      commitPerLayer(byLayer.keys(), (layer) => removeKeyframesFromLayer(layer, byLayer.get(layer.id) ?? [], frame))
    },

    moveKeyframes: (refs, deltaFrames) => {
      const byLayer = groupRefsByLayer(refs)
      commitPerLayer(byLayer.keys(), (layer, scene) =>
        moveKeyframesInLayer(layer, byLayer.get(layer.id) ?? [], deltaFrames, scene.durationFrames - 1),
      )
    },

    setPivot: (id, pivot, frame) => commitPerLayer([id], (layer) => withPivot(layer, pivot, frame)),

    applyPreset: (layerIds, preset, frame) => {
      const { fps, width, height } = get().project
      commitPerLayer(layerIds, (layer, scene) =>
        applyPresetOp(layer, preset, { frame, fps, durationFrames: scene.durationFrames, canvasWidth: width, canvasHeight: height }),
      )
    },

    setKeyframesEasing: (refs, easing, bezier, options) => {
      const byLayer = groupRefsByLayer(refs)
      commitPerLayer(byLayer.keys(), (layer) => setKeyframesEasingInLayer(layer, byLayer.get(layer.id) ?? [], easing, bezier), options)
    },

    updateLayer: (id, patch, options) => commitLayers((layers) => updateLayerOp(layers, id, patch), options),
    updateLayers: (patches) => commitLayers((layers) => updateLayersOp(layers, patches)),
    moveLayer: (id, move) => commitLayers((layers) => moveLayerOp(layers, id, move)),
    moveLayerToIndex: (id, index) => commitLayers((layers) => moveLayerToIndexOp(layers, id, index)),

    groupLayers: (ids) => commitLayers((layers) => groupLayersOp(layers, ids)),
    ungroupLayers: (ids) => commitLayers((layers) => ungroupLayersOp(layers, ids)),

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
