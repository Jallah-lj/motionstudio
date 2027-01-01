import { layerBounds } from '../engine/geometry'
import { hasAnimation } from '../engine/animation'
import { layerEnd } from '../engine/layer-transitions'
import { insightOf } from '../engine/picture-insight'
import { createProject } from '../engine/project-factory'
import { originOf } from '../engine/retouch'
import { cameraMove, steadyPath, subjectPath } from '../engine/steer'
import { grayOf } from '../engine/tracking'
import type { PictureCrop, Project, VideoLayer } from '../engine/types'
import { SceneRenderer } from '../render/scene-renderer'
import { openVideoFrames } from '../render/video-frames'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'

/** Longer side of the small pictures that are looked at. */
const SIDE = 200
export const STEADINESS = [
  { id: 'light', name: 'A little', seconds: 0.35 },
  { id: 'normal', name: 'Steady', seconds: 0.9 },
  { id: 'strong', name: 'Like a tripod', seconds: 2.2 },
] as const
export type Steadiness = (typeof STEADINESS)[number]['id']

/** Shows the whole picture of a clip by itself, frame after frame, as small pictures. */
async function look(project: Project, video: VideoLayer, durationFrames: number, every: number, see: (pixels: ImageData, frame: number) => void, progress: (share: number) => void, signal: AbortSignal): Promise<void> {
  const from = Math.max(0, video.inFrame)
  const to = Math.min(durationFrames, layerEnd(video, durationFrames)) - 1
  const frames = Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, index) => from + index * every)
  const { width, height } = video
  const stage: Project = { ...createProject({ width: Math.max(16, Math.round(width)), height: Math.max(16, Math.round(height)), fps: project.fps, durationFrames }), videoAssets: project.videoAssets }
  const plain: VideoLayer = {
    ...video, x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, visible: true, pivot: 'center', crop: null, adjust: null, retouch: undefined, steer: undefined, key: null, blend: null, mask: undefined, enter: null, exit: null, shadow: null, strokeWidth: 0,
    motionBlur: undefined, followPath: undefined, tiltX: undefined, tiltY: undefined, effects: undefined, fire: undefined, solid: undefined, smooth: false, animation: { tracks: {} },
  }
  const scene = { ...stage.scenes[0], durationFrames, background: '#000000', layers: [plain] }
  const videos = await openVideoFrames(stage, scene, frames)
  if (videos.failed.length > 0) {
    videos.close()
    throw new Error('This video could not be read.')
  }
  const renderer = new SceneRenderer(stage, scene, { scale: Math.min(1, SIDE / Math.max(stage.width, stage.height)), images: new Map(), videos: videos.pictures })
  const reader = Object.assign(document.createElement('canvas'), { width: renderer.width, height: renderer.height })
  const context = reader.getContext('2d', { willReadFrequently: true })
  try {
    if (!context) throw new Error('This browser could not read the video.')
    for (let index = 0; index < frames.length; index += 1) {
      if (signal.aborted) return
      await videos.advance(index)
      context.drawImage(renderer.renderFrame(frames[index]), 0, 0)
      see(context.getImageData(0, 0, reader.width, reader.height), frames[index])
      progress((index + 1) / frames.length)
    }
  } finally {
    renderer.destroy()
    videos.close()
  }
}

let running: AbortController | null = null
export const cancelSteering = () => running?.abort()

async function work(layerId: string, progress: (share: number | null) => void, job: (project: Project, video: VideoLayer, durationFrames: number, signal: AbortSignal) => Promise<((layer: VideoLayer) => VideoLayer) | null>, done: string): Promise<void> {
  if (running) return
  const { notify, setPlaying } = useEditorStore.getState()
  const state = useProjectStore.getState()
  const scene = selectActiveScene(state)
  const video = scene.layers.find(({ id }) => id === layerId)
  if (video?.type !== 'video') return
  setPlaying(false)
  const controller = (running = new AbortController())
  progress(0)
  try {
    const change = await job(state.project, video, scene.durationFrames, controller.signal)
    if (controller.signal.aborted || !change || useProjectStore.getState().project.id !== state.project.id) return
    useProjectStore.getState().changeLayer(layerId, (layer) => (layer.type === 'video' ? change(layer) : layer))
    notify('success', done)
  } catch (error) {
    if (!controller.signal.aborted) notify('error', error instanceof Error ? error.message : 'This video could not be read.')
  } finally {
    running = null
    progress(null)
  }
}

/** Measures how the camera shakes and moves the picture against it. */
export function steadyVideo(layerId: string, how: Steadiness, progress: (share: number | null) => void): Promise<void> {
  const { seconds } = STEADINESS.find(({ id }) => id === how)!
  return work(
    layerId,
    progress,
    async (project, video, durationFrames, signal) => {
      const moves: { x: number; y: number }[] = []
      const frames: number[] = []
      let before: ReturnType<typeof grayOf> | null = null
      await look(project, video, durationFrames, 1, ({ data, width, height }, frame) => {
        const picture = grayOf(data, width, height)
        if (before) {
          const move = cameraMove(before, picture)
          moves.push({ x: move.x / width, y: move.y / height })
        }
        frames.push(frame - originOf(video))
        before = picture
      }, progress, signal)
      if (moves.length < 2) throw new Error('This clip is too short to steady.')
      const { path, zoom } = steadyPath(moves, frames, seconds * project.fps)
      return (layer) => ({ ...layer, steer: { kind: 'steady', zoom, path } })
    },
    'The camera is steady now. The picture is a little larger, so that its edges stay hidden.',
  )
}

/** The part of a clip that lies outside the canvas, as a crop, so that it can be moved into view. */
function cropToCanvas(layer: VideoLayer, { width, height }: Pick<Project, 'width' | 'height'>): PictureCrop | null {
  const old = layer.crop ?? { left: 0, top: 0, right: 0, bottom: 0, radius: 0 }
  if (layer.rotation % 360 !== 0) return layer.crop
  const { x, y } = layerBounds({ ...layer, crop: null })
  const [w, h] = [layer.width * layer.scale, layer.height * layer.scale]
  const crop = { ...old, left: Math.max(old.left, -x / w), top: Math.max(old.top, -y / h), right: Math.max(old.right, (x + w - width) / w), bottom: Math.max(old.bottom, (y + h - height) / h) }
  return crop.left + crop.right > 0.01 || crop.top + crop.bottom > 0.01 ? crop : null
}

/** Whether something of the clip is hidden beside what is seen. */
export const canFollowSubject = (layer: VideoLayer, canvas: Pick<Project, 'width' | 'height'>): boolean => layer.crop !== null || (!hasAnimation(layer) && cropToCanvas(layer, canvas) !== null)

/** Finds what draws the eye in every part of a second, and pans a cropped clip along with it. */
export function followSubject(layerId: string, progress: (share: number | null) => void): Promise<void> {
  return work(
    layerId,
    progress,
    (project, video, durationFrames, signal) => subjectChange(project, video, durationFrames, progress, signal),
    'The clip now follows what matters in it.',
  )
}

async function subjectChange(project: Project, video: VideoLayer, durationFrames: number, progress: (share: number) => void, signal: AbortSignal): Promise<(layer: VideoLayer) => VideoLayer> {
      const crop = hasAnimation(video) ? video.crop : cropToCanvas(video, project)
      if (!crop) throw new Error('The whole clip is in view already. Crop it, or put it in a video of another shape, first.')
      const every = Math.max(1, Math.round(project.fps / 5))
      const seen: { at: number; x: number; y: number }[] = []
      await look(project, video, durationFrames, every, ({ data, width, height }, frame) => seen.push({ at: frame - originOf(video), ...insightOf(data, width, height).focus }), progress, signal)
      return (layer) => ({ ...layer, crop, steer: { kind: 'subject', zoom: 1, path: subjectPath(seen, crop, 5) } })
}

/** Lets every video of a project that lost its sides to another shape pan along with its subject. */
export async function keepSubjects(project: Project, progress: (share: number) => void, signal: AbortSignal): Promise<Project> {
  const wanted = project.scenes.flatMap((scene) => scene.layers.filter((layer): layer is VideoLayer => layer.type === 'video' && layer.visible && !layer.steer && !layer.still && canFollowSubject(layer, project)).map((layer) => ({ scene, layer })))
  const changed = new Map<string, VideoLayer>()
  for (const [index, { scene, layer }] of wanted.entries()) {
    const change = await subjectChange(project, layer, scene.durationFrames, (share) => progress((index + share) / wanted.length), signal)
    changed.set(layer.id, change(layer))
  }
  return changed.size === 0 ? project : { ...project, scenes: project.scenes.map((scene) => ({ ...scene, layers: scene.layers.map((layer) => changed.get(layer.id) ?? layer) })) }
}
