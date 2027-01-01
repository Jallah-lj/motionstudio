import { pruneAssets } from '../engine/project-media'
import { create } from 'zustand'
import { applyClipPatch, createAudioClip, splitClip } from '../engine/audio-operations'
import { isOnScreen } from '../engine/animation'
import { withPivot } from '../engine/geometry'
import { groupLayers as groupLayersOp, ungroupLayers as ungroupLayersOp } from '../engine/group-operations'
import { applyPreset as applyPresetOp } from '../engine/presets'
import type { PresetId } from '../engine/presets'
import { applyProAnimation as applyProAnimationOp } from '../engine/pro-animations'
import type { ProAnimation } from '../engine/pro-animations'
import { replacePictures as replacePicturesOp } from '../engine/picture-frames'
import { closeBrokenJoins, coversCanvas, cutsIn, setLayerTransition, transitionOn } from '../engine/layer-transitions'
import type { TransitionSide } from '../engine/layer-transitions'
import { skipSeconds } from '../engine/clip-timing'
import { shiftLayerInTime } from '../engine/video-operations'
import { createEffect } from '../engine/effects'
import type { EffectId } from '../engine/effects'
import { createTransition } from '../engine/transitions'
import type { TransitionId } from '../engine/transitions'
import type { BezierCurve } from '../utils/bezier'
import {
  addLayer as addLayerOp,
  cloneLayerWithNewIds,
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
import { createImageLayer, createLayer, createProject, canvasForVideo, createVideoLayer } from '../engine/project-factory'
import type { CreateProjectOptions } from '../engine/project-factory'
import { LIMITS } from '../engine/types'
import type {
  AnimatableProperty,
  AudioAsset,
  AudioClip,
  AudioClipPatch,
  CanvasGuides,
  EasingName,
  ImageAsset,
  KeyframeRef,
  Pivot,
  Layer,
  LayerPatch,
  LayerTransition,
  Project,
  Scene,
  ShapeLayerType,
  VideoAsset,
  VideoLayer,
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
  updateActiveScene: (patch: Partial<Pick<Scene, 'name' | 'durationFrames' | 'background' | 'markers'>>) => void
  /** Adds a marker at `frame`, or removes the one there. */
  toggleMarker: (frame: number) => void

  // ---- Layer slice ----
  addLayer: (type: ShapeLayerType, bounds: LayerBounds) => Layer
  keepMedia: (asset: ImageAsset | VideoAsset | AudioAsset) => void
  unpinMedia: (id: string) => void
  addImageLayer: (asset: ImageAsset, bounds: LayerBounds) => Layer
  /** Adds a video that fills the canvas from `startFrame`, making the scene longer if it doesn't fit. */
  addVideoLayer: (asset: VideoAsset, startFrame: number) => VideoLayer
  /** Shows other photos in existing image layers, by layer id, keeping their frames and animation. */
  replacePictures: (pictures: ReadonlyMap<string, ImageAsset | VideoAsset>) => void
  /** Shows a copy without its background. `offset`: seconds of the video skipped at the start of the copy. */
  setCutout: (id: string, asset: ImageAsset | VideoAsset, offset: number) => void
  restoreBackground: (id: string) => void
  /** Changes how fast a video plays. The scene gets longer if a slowed-down clip needs it. */
  setVideoSpeed: (id: string, speed: number) => void
  /** Moves a layer along the timeline with its keyframes. */
  shiftLayer: (id: string, deltaFrames: number) => void
  /** Inserts copies of `layers` (fresh ids) above the current layers; returns the new ids. */
  insertLayerCopies: (layers: readonly Layer[], assets: readonly (ImageAsset | VideoAsset)[], offset: number) => string[]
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

  /** Any edit to the whole active scene, by a pure engine operation. */
  editScene: (change: (scene: Scene) => Scene, options?: CommitOptions) => void
  setGuides: (guides: CanvasGuides) => void

  // ---- Keyframe slice ----
  toggleKeyframe: (layerId: string, property: AnimatableProperty, frame: number) => void
  removeKeyframes: (refs: readonly KeyframeRef[], frame: number) => void
  moveKeyframes: (refs: readonly KeyframeRef[], deltaFrames: number) => void
  setKeyframesEasing: (refs: readonly KeyframeRef[], easing: EasingName, bezier?: BezierCurve, options?: CommitOptions) => void
  /** Changes the rotation point without moving the object at `frame`. */
  setPivot: (id: string, pivot: Pivot, frame: number) => void
  /** Any edit to one layer, by a pure engine operation. */
  changeLayer: (id: string, change: (layer: Layer) => Layer, options?: CommitOptions) => void
  /** Adds a ready-made animation starting at `frame`. */
  acceptDraft: (original: Scene, draft: Scene, revision: number) => boolean
  applyPreset: (layerIds: readonly string[], preset: PresetId, frame: number) => void
  /** Puts a finished move where it belongs: at the start, at the end, over the whole time or at `frame`. */
  applyProAnimation: (layerIds: readonly string[], animation: ProAnimation, frame: number) => void

  /**
   * Sets how layers arrive or leave. `change` gets the transition there is now and whether
   * the layer fills the canvas; null means none. Keyframes are never touched.
   */
  setTransitions: (layerIds: readonly string[], side: TransitionSide, change: (now: LayerTransition | null, covers: boolean) => LayerTransition | null, options?: CommitOptions) => void
  /** Puts one transition on every cut between clips. Returns how many there are. */
  transitionEverywhere: (transition: LayerTransition) => number

  /** Cuts layers in two at `frame`; returns the ids of the second halves. */
  splitLayers: (ids: readonly string[], frame: number) => string[]
  /** Adds a layer already set up by the caller, above everything else. */
  addPreparedLayer: (layer: Layer) => Layer
  /** Adds several layers as one step. Returns their ids. */
  addPreparedLayers: (layers: readonly Layer[]) => string[]
  /** Adds shapes that cover and uncover the canvas, fully covering it at `frame`. */
  addTransition: (id: TransitionId, frame: number) => string[]
  addEffect: (id: EffectId, frame: number) => string[]

  // ---- Sound slice ----
  addAudioClip: (asset: AudioAsset, startFrame: number, patch?: AudioClipPatch) => AudioClip
  /** Puts another sound where one is, with its place, volume and fades. The part of it that plays begins at `offset`. */
  replaceAudioClip: (id: string, asset: AudioAsset, offset: number) => boolean
  /** Gives a video's sound a clip of its own and mutes the video, in one step. */
  separateSound: (layerId: string, asset: AudioAsset, clip: AudioClip) => void
  /** Adds sounds, and captions if given, in one step. The video becomes at least `durationFrames` long. */
  addVoices: (assets: readonly AudioAsset[], clips: readonly AudioClip[], durationFrames: number, captions: Layer | null) => void
  updateAudioClip: (id: string, patch: AudioClipPatch, options?: CommitOptions) => void
  removeAudioClip: (id: string) => void
  duplicateAudioClip: (id: string) => string | null
  /** Cuts a sound at `frame`; returns the second half's id, or null when the frame is outside it. */
  splitAudioClip: (id: string, frame: number) => string | null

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

function groupRefsByLayer(refs: readonly KeyframeRef[]): Map<string, KeyframeRef[]> {
  const byLayer = new Map<string, KeyframeRef[]>()
  for (const ref of refs) byLayer.set(ref.layerId, [...(byLayer.get(ref.layerId) ?? []), ref])
  return byLayer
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
          return layers === scene.layers ? scene : { ...scene, layers: closeBrokenJoins(scene.layers, layers) }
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
          return changed ? { ...scene, layers: closeBrokenJoins(scene.layers, layers) } : scene
        }),
      options,
    )
  }

  function commitAudio(transform: (clips: AudioClip[], project: Project) => AudioClip[], options?: CommitOptions): void {
    const { activeSceneId } = get()
    commit((project) => {
      const next = replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
        const audio = transform(scene.audio, project)
        return audio === scene.audio ? scene : { ...scene, audio }
      })
      return next === project ? project : pruneAssets(next)
    }, options)
  }

  function insertLayers(layers: readonly Layer[]): void {
    const count = selectLayers(get()).length + layers.length
    if (count > LIMITS.layersPerScene) throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
    commitLayers((current) => layers.reduce((stack, layer) => addLayerOp(stack, layer), current))
  }

  function insertClip(clip: AudioClip): void {
    if (selectActiveScene(get()).audio.length >= LIMITS.audioClipsPerScene) {
      throw new Error(`A scene can contain at most ${LIMITS.audioClipsPerScene} sounds.`)
    }
    commitAudio((clips) => [...clips, clip])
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
          if (patch.markers !== undefined) {
            const frames = patch.markers.map(Math.round).filter((frame) => frame >= 0 && frame <= LIMITS.maxDurationFrames)
            next.markers = [...new Set(frames)].sort((a, b) => a - b).slice(0, LIMITS.markersPerScene)
          }
          const changed = next.markers !== scene.markers || next.name !== scene.name || next.durationFrames !== scene.durationFrames || next.background !== scene.background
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

    keepMedia: (asset) => {
      commit((project) => {
        if (project.mediaIds?.includes(asset.id)) return project
        const keep = { ...project, mediaIds: [...(project.mediaIds ?? []), asset.id] }
        function include<T extends { id: string }>(assets: T[], item: T, limit: number) {
          if (assets.some(({ id }) => id === item.id)) return assets
          if (assets.length >= limit) throw new Error('This project has reached its media limit.')
          return [...assets, item]
        }
        if (!('width' in asset)) return { ...keep, audioAssets: include(project.audioAssets, asset, LIMITS.audioAssetsPerProject) }
        if ('durationSeconds' in asset) return { ...keep, videoAssets: include(project.videoAssets, asset, LIMITS.videoAssetsPerProject) }
        return { ...keep, assets: include(project.assets, asset, LIMITS.assetsPerProject) }
      })
    },

    unpinMedia: (id) => commit((project) => pruneAssets({ ...project, mediaIds: project.mediaIds?.filter((key) => key !== id) })),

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

    toggleMarker: (frame) => {
      const { markers } = selectActiveScene(get())
      get().updateActiveScene({ markers: markers.includes(frame) ? markers.filter((marker) => marker !== frame) : [...markers, frame] })
    },

    replacePictures: (pictures) => {
      const { id } = selectActiveScene(get())
      const assets = get().project.assets
      const added = new Set([...pictures.values()].filter((asset) => 'dataUrl' in asset).map(({ id }) => id))
      for (const asset of assets) added.delete(asset.id)
      if (assets.length + added.size > LIMITS.assetsPerProject) throw new Error(`A project can contain at most ${LIMITS.assetsPerProject} images.`)
      const videos = get().project.videoAssets
      const newVideos = new Set([...pictures.values()].filter((asset) => 'durationSeconds' in asset && !videos.some(({ id }) => id === asset.id)))
      if (videos.length + newVideos.size > LIMITS.videoAssetsPerProject) throw new Error(`A project can contain at most ${LIMITS.videoAssetsPerProject} videos.`)
      commit((project) => pruneAssets(replacePicturesOp(project, id, pictures)))
    },

    setCutout: (id, asset, offset) => {
      const scene = selectActiveScene(get())
      commit((project) => {
        const added = 'durationSeconds' in asset ? { ...project, videoAssets: [...project.videoAssets, asset] } : { ...project, assets: [...project.assets, asset] }
        return pruneAssets(
          replaceScene(added, scene.id, (target) => ({
            ...target,
            layers: target.layers.map((layer) => {
              if (layer.id !== id || (layer.type !== 'image' && layer.type !== 'video')) return layer
              // Cutting a second time may begin later in what was cut before.
              const original = layer.original ? { ...layer.original, offset: layer.original.offset + offset } : { assetId: layer.assetId, offset }
              if (layer.type === 'image') return { ...layer, assetId: asset.id, original }
              return { ...skipSeconds(layer, offset, project.fps), assetId: asset.id, original }
            }),
          })),
        )
      })
    },

    restoreBackground: (id) => {
      const { fps } = get().project
      const scene = selectActiveScene(get())
      commit((project) =>
        pruneAssets(
          replaceScene(project, scene.id, (target) => ({
            ...target,
            layers: target.layers.map((layer) => {
              if (layer.id !== id || (layer.type !== 'image' && layer.type !== 'video') || !layer.original) return layer
              const { assetId, offset } = layer.original
              if (layer.type === 'image') return { ...layer, assetId, original: null }
              return { ...skipSeconds(layer, -offset, fps), assetId, original: null }
            }),
          })),
        ),
      )
    },

    setVideoSpeed: (id, speed) => {
      const { project, activeSceneId } = get()
      commit((current) =>
        replaceScene(current, getActiveScene(project, activeSceneId).id, (scene) => {
          const layers = updateLayerOp(scene.layers, id, { speed })
          if (layers === scene.layers) return scene
          const end = layers.find((layer) => layer.id === id)?.outFrame ?? 0
          return { ...scene, layers, durationFrames: Math.max(scene.durationFrames, end) }
        }),
      )
    },

    addVideoLayer: (asset, startFrame) => {
      const { project, activeSceneId } = get()
      const scene = getActiveScene(project, activeSceneId)
      if (scene.layers.length >= LIMITS.layersPerScene) throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
      const known = project.videoAssets.some((item) => item.id === asset.id)
      if (!known && project.videoAssets.length >= LIMITS.videoAssetsPerProject) throw new Error(`A project can contain at most ${LIMITS.videoAssetsPerProject} videos.`)
      // Nothing in the project yet: it takes the shape of the video. Otherwise all of the video is shown on the canvas there is.
      const untouched = project.scenes.every(({ layers, audio }) => layers.length === 0 && audio.length === 0)
      const canvas = untouched ? canvasForVideo(asset) : { width: project.width, height: project.height }
      const layer = createVideoLayer(asset, asset.name || nextLayerName(scene.layers, 'video'), startFrame, { ...canvas, fps: project.fps }, 'whole')
      commit((current) =>
        replaceScene({ ...current, ...canvas, videoAssets: known ? current.videoAssets : [...current.videoAssets, asset] }, scene.id, (target) => ({
          ...target,
          durationFrames: Math.min(LIMITS.maxDurationFrames, Math.max(target.durationFrames, layer.outFrame ?? 0)),
          layers: addLayerOp(target.layers, layer),
        })),
      )
      return layer
    },

    shiftLayer: (id, deltaFrames) => commitPerLayer([id], (layer, scene) => shiftLayerInTime(layer, deltaFrames, scene.durationFrames)),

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
      const knownAssets = new Set([...project.assets, ...project.videoAssets].map((asset) => asset.id))
      const copies = [...layers]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((layer) => cloneLayerWithNewIds(layer, offset, copyGroup(layer.groupId)))
        // The picture with its background stays behind when copying to another project.
        .map((layer) => ('original' in layer && layer.original && !knownAssets.has(layer.original.assetId) ? { ...layer, original: null } : layer))
      const neededAssetIds = new Set(copies.flatMap((layer) => ('assetId' in layer ? [layer.assetId] : [])))
      const newAssets = assets.filter((asset) => neededAssetIds.has(asset.id) && !knownAssets.has(asset.id))
      const missing = [...neededAssetIds].some((assetId) => !knownAssets.has(assetId) && !newAssets.some((a) => a.id === assetId))
      if (missing) throw new Error('The copied photos or videos are no longer available.')
      const newImages = newAssets.filter((asset): asset is ImageAsset => !('durationSeconds' in asset))
      const newVideos = newAssets.filter((asset): asset is VideoAsset => 'durationSeconds' in asset)
      if (project.assets.length + newImages.length > LIMITS.assetsPerProject || project.videoAssets.length + newVideos.length > LIMITS.videoAssetsPerProject) {
        throw new Error(`A project can contain at most ${LIMITS.assetsPerProject} images.`)
      }
      commit((current) => {
        const withAssets = newAssets.length > 0 ? { ...current, assets: [...current.assets, ...newImages], videoAssets: [...current.videoAssets, ...newVideos] } : current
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
            return layers.length === scene.layers.length ? scene : { ...scene, layers: closeBrokenJoins(scene.layers, layers) }
          }),
        ),
      )
    },

    editScene: (change, options) => {
      const { activeSceneId } = get()
      commit((project) => {
        const next = replaceScene(project, getActiveScene(project, activeSceneId).id, (scene) => {
          const changed = change(scene)
          return changed === scene || changed.layers === scene.layers ? changed : { ...changed, layers: closeBrokenJoins(scene.layers, changed.layers) }
        })
        return next === project ? project : pruneAssets(next)
      }, options)
    },

    setGuides: (guides) =>
      commit((project) => {
        const tidy = (lines: number[], size: number) => [...new Set(lines.map(Math.round))].filter((at) => at >= 0 && at <= size).slice(0, LIMITS.guidesPerAxis)
        const next = { x: tidy(guides.x, project.width), y: tidy(guides.y, project.height) }
        return { ...project, guides: next.x.length + next.y.length > 0 ? next : undefined }
      }),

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

    changeLayer: (id, change, options) => commitPerLayer([id], change, options),

    setPivot: (id, pivot, frame) => commitPerLayer([id], (layer) => withPivot(layer, pivot, frame)),

    acceptDraft: (original, draft, revision) => {
      const state = get()
      if (state.revision !== revision || selectActiveScene(state) !== original || original.id !== draft.id || draft === original) return false
      commit(project => replaceScene(project, original.id, () => draft))
      return true
    },

    applyPreset: (layerIds, preset, frame) => {
      const { fps, width, height } = get().project
      commitPerLayer(layerIds, (layer, scene) =>
        applyPresetOp(layer, preset, { frame, fps, durationFrames: scene.durationFrames, canvasWidth: width, canvasHeight: height }),
      )
    },

    applyProAnimation: (layerIds, animation, frame) => {
      const { fps, width, height } = get().project
      commitPerLayer(layerIds, (layer, scene) =>
        applyProAnimationOp(layer, animation, { frame, fps, durationFrames: scene.durationFrames, canvasWidth: width, canvasHeight: height }),
      )
    },

    setTransitions: (layerIds, side, change, options) => {
      const { fps, width, height } = get().project
      const stage = { fps, width, height, durationFrames: selectActiveScene(get()).durationFrames }
      commitLayers(
        (layers) =>
          layerIds.reduce((current, id) => {
            const layer = current.find((candidate) => candidate.id === id)
            return layer ? setLayerTransition(current, id, side, change(transitionOn(current, layer, side), coversCanvas(layer, stage)), stage) : current
          }, layers),
        options,
      )
    },

    transitionEverywhere: (transition) => {
      const { fps, width, height } = get().project
      const stage = { fps, width, height, durationFrames: selectActiveScene(get()).durationFrames }
      const cuts = cutsIn(selectLayers(get()), stage)
      commitLayers((layers) => cuts.reduce((current, { id }) => setLayerTransition(current, id, 'enter', transition, stage), layers))
      return cuts.length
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

    addPreparedLayer: (layer) => {
      insertLayers([layer])
      return selectLayers(get()).find((candidate) => candidate.id === layer.id) ?? layer
    },

    addPreparedLayers: (layers) => {
      insertLayers(layers)
      return layers.map(({ id }) => id)
    },

    addTransition: (id, frame) => {
      const { width, height, fps } = get().project
      const { durationFrames } = selectActiveScene(get())
      const layers = createTransition(id, { frame, fps, durationFrames, width, height })
      insertLayers(layers)
      return layers.map((layer) => layer.id)
    },

    addEffect: (id, frame) => {
      const { width, height, fps } = get().project
      const { durationFrames } = selectActiveScene(get())
      const layers = createEffect(id, { frame, fps, durationFrames, width, height })
      insertLayers(layers)
      return layers.map((layer) => layer.id)
    },

    splitLayers: (ids, frame) => {
      const { durationFrames } = selectActiveScene(get())
      const cut = selectLayers(get()).filter(
        (layer) => ids.includes(layer.id) && !layer.locked && isOnScreen(layer, frame) && frame > layer.inFrame && frame < durationFrames,
      )
      if (cut.length === 0) return []
      const groups = new Map<string, string>()
      const groupFor = (id: string | null) => {
        if (id && !groups.has(id)) groups.set(id, createId())
        return id && cut.filter((layer) => layer.groupId === id).length > 1 ? groups.get(id)! : null
      }
      const halves = new Map(cut.map((layer) => [layer.id, { ...cloneLayerWithNewIds(layer, 0, groupFor(layer.groupId)), inFrame: frame, enter: null }]))
      if (selectLayers(get()).length + halves.size > LIMITS.layersPerScene) throw new Error(`A scene can contain at most ${LIMITS.layersPerScene} layers.`)
      // Each second half sits just above its first half, so the picture doesn't change.
      commitLayers((layers) =>
        [...layers]
          .sort((a, b) => a.zIndex - b.zIndex)
          .flatMap((layer) => (halves.has(layer.id) ? [{ ...layer, outFrame: frame, exit: null }, halves.get(layer.id)!] : [layer]))
          .map((layer, zIndex) => ({ ...layer, zIndex })),
      )
      return [...halves.values()].map((layer) => layer.id)
    },

    addAudioClip: (asset, startFrame, patch) => {
      const { project, activeSceneId } = get()
      const scene = getActiveScene(project, activeSceneId)
      if (scene.audio.length >= LIMITS.audioClipsPerScene) throw new Error(`A scene can contain at most ${LIMITS.audioClipsPerScene} sounds.`)
      const known = project.audioAssets.some((existing) => existing.id === asset.id)
      if (!known && project.audioAssets.length >= LIMITS.audioAssetsPerProject) {
        throw new Error(`A project can contain at most ${LIMITS.audioAssetsPerProject} different sounds.`)
      }
      const plain = createAudioClip(asset, Math.min(startFrame, scene.durationFrames - 1))
      const clip = patch ? applyClipPatch(plain, patch, asset.durationSeconds) : plain
      commit((current) => {
        const withAsset = known ? current : { ...current, audioAssets: [...current.audioAssets, asset] }
        return replaceScene(withAsset, scene.id, (target) => ({ ...target, audio: [...target.audio, clip] }))
      })
      return clip
    },

    replaceAudioClip: (id, asset, offset) => {
      const { activeSceneId } = get()
      let found = false
      commit((current) => {
        const scene = getActiveScene(current, activeSceneId)
        const old = scene.audio.find((clip) => clip.id === id)
        if (!old) return current
        found = true
        // What was set for the old recording alone goes with it.
        const next = applyClipPatch({ ...old, enhance: undefined, levels: undefined, assetId: asset.id, name: asset.name }, { offset, duration: old.duration }, asset.durationSeconds)
        const withAsset = current.audioAssets.some((known) => known.id === asset.id) ? current : { ...current, audioAssets: [...current.audioAssets, asset] }
        return pruneAssets(replaceScene(withAsset, scene.id, (target) => ({ ...target, audio: target.audio.map((clip) => (clip.id === id ? next : clip)) })))
      })
      return found
    },

    separateSound: (layerId, asset, clip) => {
      const { activeSceneId } = get()
      commit((current) => {
        const withAsset = current.audioAssets.some((known) => known.id === asset.id) ? current : { ...current, audioAssets: [...current.audioAssets, asset] }
        return replaceScene(withAsset, getActiveScene(current, activeSceneId).id, (scene) => ({ ...scene, audio: [...scene.audio, clip], layers: scene.layers.map((layer) => (layer.id === layerId && layer.type === 'video' ? { ...layer, muted: true } : layer)) }))
      })
    },

    addVoices: (assets, clips, durationFrames, captions) => {
      const { activeSceneId } = get()
      commit((current) =>
        replaceScene({ ...current, audioAssets: [...current.audioAssets, ...assets] }, getActiveScene(current, activeSceneId).id, (scene) => ({
          ...scene,
          durationFrames: Math.max(scene.durationFrames, durationFrames),
          audio: [...scene.audio, ...clips],
          layers: captions ? [...scene.layers, { ...captions, zIndex: Math.max(-1, ...scene.layers.map(({ zIndex }) => zIndex)) + 1 }] : scene.layers,
        })),
      )
    },

    updateAudioClip: (id, patch, options) =>
      commitAudio((clips, project) => {
        const clip = clips.find((candidate) => candidate.id === id)
        const asset = project.audioAssets.find((candidate) => candidate.id === clip?.assetId)
        if (!clip || !asset) return clips
        const next = applyClipPatch(clip, patch, asset.durationSeconds)
        return next === clip ? clips : clips.map((candidate) => (candidate === clip ? next : candidate))
      }, options),

    removeAudioClip: (id) => commitAudio((clips) => (clips.some((clip) => clip.id === id) ? clips.filter((clip) => clip.id !== id) : clips)),

    duplicateAudioClip: (id) => {
      const { project } = get()
      const scene = selectActiveScene(get())
      const clip = scene.audio.find((candidate) => candidate.id === id)
      if (!clip) return null
      // Right after the original, which is how a loop is repeated.
      const startFrame = Math.min(clip.startFrame + Math.round(clip.duration * project.fps), LIMITS.maxDurationFrames)
      const copy = { ...clip, id: createId(), startFrame }
      insertClip(copy)
      return copy.id
    },

    splitAudioClip: (id, frame) => {
      const clip = selectActiveScene(get()).audio.find((candidate) => candidate.id === id)
      const parts = clip && splitClip(clip, frame, get().project.fps)
      if (!parts) return null
      if (selectActiveScene(get()).audio.length >= LIMITS.audioClipsPerScene) {
        throw new Error(`A scene can contain at most ${LIMITS.audioClipsPerScene} sounds.`)
      }
      commitAudio((clips) => clips.flatMap((candidate) => (candidate.id === id ? parts : [candidate])))
      return parts[1].id
    },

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
