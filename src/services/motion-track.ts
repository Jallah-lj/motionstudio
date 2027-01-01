import { isOnScreen, resolveLayerAtFrame } from '../engine/animation'
import { pivotOffset } from '../engine/geometry'
import { sanitizeAnimatedValue } from '../engine/keyframe-operations'
import { sortByZIndex } from '../engine/layer-operations'
import { layerEnd } from '../engine/layer-transitions'
import { originOf } from '../engine/retouch'
import { BoxTracker, calm, grayOf, LOST, thinOut, trackKeys } from '../engine/tracking'
import type { Gray, Series, TrackStep } from '../engine/tracking'
import type { AnimatableProperty, KeyframeTracks, Layer, Project, RetouchSpot, VideoLayer } from '../engine/types'
import { SceneRenderer } from '../render/scene-renderer'
import { openVideoFrames } from '../render/video-frames'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../stores/project-store'
import { useStageStore } from '../stores/stage-store'
import type { StageTool } from '../stores/stage-store'
import { playPath } from './motion-tools'

/** Longer side of the pictures that are searched. Places are still found to a fraction of a pixel. */
const SIDE = 480

type Tracking = Extract<StageTool, { kind: 'track' }>

/** Opens the frame with which something in a video is chosen. */
export function startTracking(layerId: string, follow: Tracking['follow'], spotId?: string): void {
  const state = useProjectStore.getState()
  const { currentFrame, notify, setPlaying } = useEditorStore.getState()
  const layers = sortByZIndex(selectLayers(state))
  const video = follow !== 'layer' ? layers.find((layer) => layer.id === layerId) : layers.filter((layer) => layer.type === 'video' && layer.visible && isOnScreen(layer, currentFrame) && layer.id !== layerId).at(-1)
  if (video?.type !== 'video' || !isOnScreen(video, currentFrame)) {
    notify('info', 'Move the playhead to where a video is showing, then try again.')
    return
  }
  setPlaying(false)
  const side = Math.min(state.project.width, state.project.height) * 0.2
  const shown = resolveLayerAtFrame(video, currentFrame)
  const follower = layers.find((layer) => layer.id === layerId)
  const start = follow === 'layer' && follower ? resolveLayerAtFrame(follower, currentFrame) : shown
  const mask = follow === 'mask' ? shown.mask : follow === 'spot' ? shown.retouch?.find(({ id }) => id === spotId) : undefined
  const pivot = pivotOffset(start)
  const middle = mask ? onCanvas(shown, mask.x * shown.width, mask.y * shown.height) : { x: start.x + pivot.x, y: start.y + pivot.y }
  const [width, height] = mask ? [mask.width * shown.width * shown.scale, mask.height * shown.height * shown.scale].map((size) => Math.max(side / 2, size * 0.8)) : [side, side]
  useStageStore.getState().setTool({ kind: 'track', layerId, videoId: video.id, follow, spotId, size: follow !== 'layer', progress: null, box: { x: middle.x - width / 2, y: middle.y - height / 2, width, height } })
}

/** From a place in a layer's own box to the canvas. */
function onCanvas(layer: Layer, x: number, y: number) {
  const pivot = pivotOffset(layer)
  const turn = (layer.rotation * Math.PI) / 180
  const [dx, dy] = [(x - pivot.x) * layer.scale, (y - pivot.y) * layer.scale]
  return { x: layer.x + pivot.x + dx * Math.cos(turn) - dy * Math.sin(turn), y: layer.y + pivot.y + dx * Math.sin(turn) + dy * Math.cos(turn) }
}
/** And back. */
function inLayer(layer: Layer, x: number, y: number) {
  const pivot = pivotOffset(layer)
  const turn = (-layer.rotation * Math.PI) / 180
  const [dx, dy] = [x - layer.x - pivot.x, y - layer.y - pivot.y]
  return { x: pivot.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) / layer.scale, y: pivot.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) / layer.scale }
}

export interface TrackedFrame extends TrackStep {
  frame: number
}

/** Follows what is in the box through the video, forwards and backwards from `frame`. Places are in canvas pixels. */
export async function followBox(project: Project, video: VideoLayer, durationFrames: number, frame: number, box: Tracking['box'], onProgress: (share: number) => void, signal: AbortSignal): Promise<TrackedFrame[]> {
  // The video by itself, placed as it is, without anything that would hide what is followed.
  const plain: VideoLayer = { ...video, visible: true, opacity: 1, enter: null, exit: null, blend: null, mask: undefined, retouch: undefined, motionBlur: undefined, followPath: undefined, tiltX: undefined, tiltY: undefined, effects: undefined, fire: undefined, solid: undefined, smooth: false }
  const scene = { ...selectActiveScene(useProjectStore.getState()), background: '#000000', layers: [plain], audio: [] }
  const from = Math.max(0, plain.inFrame)
  const to = Math.min(durationFrames, layerEnd(plain, durationFrames)) - 1
  const frames = Array.from({ length: to - from + 1 }, (_, index) => from + index)
  const videos = await openVideoFrames(project, scene, frames)
  if (videos.failed.length > 0) {
    videos.close()
    throw new Error('This video could not be read.')
  }
  const scale = Math.min(1, SIDE / Math.max(project.width, project.height))
  const renderer = new SceneRenderer(project, scene, { scale, images: new Map(), videos: videos.pictures })
  const [sx, sy] = [renderer.width / project.width, renderer.height / project.height]
  const reader = document.createElement('canvas')
  reader.width = renderer.width
  reader.height = renderer.height
  const context = reader.getContext('2d', { willReadFrequently: true })
  const start = { x: (box.x + box.width / 2) * sx, y: (box.y + box.height / 2) * sy, width: Math.max(8, box.width * sx), height: Math.max(8, box.height * sy) }
  const earlier: Gray[] = []
  const found: TrackedFrame[] = []
  const keep = (at: number, step: TrackStep): TrackedFrame => ({ frame: at, x: step.x / sx, y: step.y / sy, scale: step.scale, score: step.score })
  /** Things may be hidden for a moment, so it only gives up after several bad pictures. */
  const chase = (tracker: BoxTracker) => {
    let missed = 0
    return (at: number, picture: Gray): TrackedFrame | null | 'lost' => {
      const step = tracker.step(picture)
      missed = step.score < LOST ? missed + 1 : 0
      return missed > 8 ? 'lost' : missed > 0 ? null : keep(at, step)
    }
  }
  try {
    if (!context) throw new Error('This browser could not read the video.')
    let forwards: ReturnType<typeof chase> | null = null
    for (let index = 0; index < frames.length; index += 1) {
      if (signal.aborted) return []
      await videos.advance(index)
      context.drawImage(renderer.renderFrame(frames[index]), 0, 0)
      const picture = grayOf(context.getImageData(0, 0, reader.width, reader.height).data, reader.width, reader.height)
      if (frames[index] < frame) earlier.push(picture)
      else if (!forwards) {
        const tracker = new BoxTracker(picture, start)
        if (!tracker.hasDetail) throw new Error('There is too little to see in the frame. Choose something with clear edges, such as an eye, a logo or a corner.')
        forwards = chase(tracker)
        found.push(keep(frames[index], { ...start, scale: 1, score: 1 }))
        const backwards = chase(new BoxTracker(picture, start))
        for (let back = earlier.length - 1; back >= 0; back -= 1) {
          const step = backwards(frames[back], earlier[back])
          if (step === 'lost') break
          if (step) found.unshift(step)
          if (back % 12 === 0) await new Promise((resolve) => setTimeout(resolve))
          if (signal.aborted) return []
        }
        earlier.length = 0
      } else {
        const step = forwards(frames[index], picture)
        if (step === 'lost') break
        if (step) found.push(step)
      }
      onProgress((index + 1) / frames.length)
    }
    return found
  } finally {
    renderer.destroy()
    videos.close()
  }
}

/** Keyframes with which a layer, or a video's own mask, stays on what was followed. */
export function followingTracks(layer: Layer, found: readonly TrackedFrame[], frame: number, follow: Tracking['follow'], size: boolean): KeyframeTracks {
  const [xs, ys, scales] = [calm(found.map(({ x }) => x)), calm(found.map(({ y }) => y)), calm(calm(found.map(({ scale }) => (size ? scale : 1))))]
  const origin = Math.max(0, found.findIndex((step) => step.frame === frame))
  const at = resolveLayerAtFrame(layer, frame)
  if (follow === 'mask') {
    if (!at.mask) return {}
    const { mask } = at
    const first = inLayer(at, xs[origin], ys[origin])
    const series: Series[] = found.map((step, index) => {
      const shown = resolveLayerAtFrame(layer, step.frame)
      const place = inLayer(shown, xs[index], ys[index])
      const grown = (scales[index] / scales[origin]) * (at.scale / shown.scale)
      return { frame: step.frame, values: [(place.x + (mask.x * at.width - first.x) * grown) / shown.width, (place.y + (mask.y * at.height - first.y) * grown) / shown.height, mask.width * grown, mask.height * grown] }
    })
    const thin = thinOut(series, [0.5 / at.width, 0.5 / at.height, 0.006, 0.006])
    return { maskX: trackKeys(thin, 0, 4), maskY: trackKeys(thin, 1, 4), ...(size ? { maskWidth: trackKeys(thin, 2, 4), maskHeight: trackKeys(thin, 3, 4) } : {}) }
  }
  const pivot = pivotOffset(at)
  const away = { x: at.x + pivot.x - xs[origin], y: at.y + pivot.y - ys[origin] }
  const series: Series[] = found.map((step, index) => {
    const grown = scales[index] / scales[origin]
    return { frame: step.frame, values: [xs[index] + away.x * grown - pivot.x, ys[index] + away.y * grown - pivot.y, at.scale * grown] }
  })
  const thin = thinOut(series, [0.6, 0.6, 0.008])
  return { x: trackKeys(thin, 0), y: trackKeys(thin, 1), ...(size ? { scale: trackKeys(thin, 2, 4) } : {}) }
}

/** The way of a retouched place that stays on what was followed. */
export function followingSpot(layer: Layer, spotId: string, found: readonly TrackedFrame[], frame: number, size: boolean): RetouchSpot[] | undefined {
  const [xs, ys, scales] = [calm(found.map(({ x }) => x)), calm(found.map(({ y }) => y)), calm(calm(found.map(({ scale }) => (size ? scale : 1))))]
  const origin = Math.max(0, found.findIndex((step) => step.frame === frame))
  const at = resolveLayerAtFrame(layer, frame)
  const spot = at.retouch?.find(({ id }) => id === spotId)
  if (!spot) return layer.retouch
  const first = inLayer(at, xs[origin], ys[origin])
  const series: Series[] = found.map((step, index) => {
    const shown = resolveLayerAtFrame(layer, step.frame)
    const place = inLayer(shown, xs[index], ys[index])
    const grown = (scales[index] / scales[origin]) * (at.scale / shown.scale)
    return { frame: step.frame, values: [(place.x + (spot.x * at.width - first.x) * grown) / shown.width, (place.y + (spot.y * at.height - first.y) * grown) / shown.height, grown] }
  })
  const path = thinOut(series, [0.5 / at.width, 0.5 / at.height, 0.006]).map(({ frame: when, values: [x, y, scale] }) => ({ at: when - originOf(layer), x: Math.max(-10, Math.min(10, x)), y: Math.max(-10, Math.min(10, y)), scale: Math.max(0.05, Math.min(20, scale)) }))
  return layer.retouch?.map((other) => (other.id === spotId ? { ...spot, path } : other))
}

let running: AbortController | null = null

export function cancelTracking(): void {
  running?.abort()
  running = null
  useStageStore.getState().setTool(null)
}

export async function runTracking(tool: Tracking): Promise<void> {
  const { notify, currentFrame } = useEditorStore.getState()
  const state = useProjectStore.getState()
  const scene = selectActiveScene(state)
  const video = scene.layers.find((layer) => layer.id === tool.videoId)
  if (video?.type !== 'video' || running) return
  const controller = new AbortController()
  running = controller
  const { changeTrack, setTool } = useStageStore.getState()
  changeTrack({ progress: 0 })
  try {
    const found = await followBox(state.project, video, scene.durationFrames, currentFrame, tool.box, (progress) => changeTrack({ progress }), controller.signal)
    if (controller.signal.aborted) return
    setTool(null)
    if (found.length < 3) {
      notify('error', 'It could not be followed. Try a larger frame around something with clear edges.')
      return
    }
    useProjectStore.getState().changeLayer(tool.layerId, (layer) => {
      if (tool.follow === 'spot') return { ...layer, retouch: followingSpot(layer, tool.spotId!, found, currentFrame, tool.size) }
      const tracks = followingTracks(layer, found, currentFrame, tool.follow, tool.size)
      const safe = Object.fromEntries(Object.entries(tracks).map(([property, keys]) => [property, keys?.map((key) => ({ ...key, value: sanitizeAnimatedValue(property as AnimatableProperty, key.value) }))]))
      return { ...layer, animation: { tracks: { ...layer.animation.tracks, ...safe } } }
    })
    const { fps } = state.project
    const [first, last] = [found[0].frame, found[found.length - 1].frame]
    const end = Math.min(scene.durationFrames, layerEnd(video, scene.durationFrames)) - 1
    const seconds = (frames: number) => `${(frames / fps).toFixed(1)} s`
    if (end - last > fps / 3 || first - video.inFrame > fps / 3) notify('info', `Followed it from ${seconds(first)} to ${seconds(last)}. Outside that it was hidden or out of the picture.`)
    else notify('success', 'It now follows the video all the way.')
    playPath(first, Math.min(last, first + fps * 4))
  } catch (error) {
    if (!controller.signal.aborted) {
      changeTrack({ progress: null })
      notify('error', error instanceof Error ? error.message : 'It could not be followed.')
    }
  } finally {
    if (running === controller) running = null
  }
}
