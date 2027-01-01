import { layerBounds } from '../engine/geometry'
import { cropToAspect } from '../engine/layer-looks'
import { createProject } from '../engine/project-factory'
import type { VideoAsset } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { importVideoFile } from './media-import'
import { startNewProject } from './project-session'

/** Records the camera, the screen or both. Nothing leaves the device: the results are ordinary clips in the project. */

export type RecordSource = 'camera' | 'screen' | 'both'
/** Keeps a forgotten recording from filling the storage. */
export const MOST_RECORDING_SECONDS = 30 * 60

/** Most compatible first. */
const FORMATS = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

export const canRecordCamera = (): boolean => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
/** Phones can't share their screen with a web page. */
export const canRecordScreen = (): boolean => canRecordCamera() && 'getDisplayMedia' in navigator.mediaDevices && !window.motionstudioDesktop

export function recordingProblem(error: unknown, source: RecordSource): string {
  const name = error instanceof DOMException ? error.name : ''
  const what = source === 'camera' ? 'the camera and microphone' : source === 'screen' ? 'the screen' : 'the screen, camera and microphone'
  if (name === 'NotAllowedError' || name === 'SecurityError') return `MotionStudio was not allowed to use ${what}. Allow it in your browser’s settings for this site, then try again.`
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera or microphone was found.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera or microphone is busy. Close other apps that use it, such as a call, and try again.'
  return error instanceof Error && error.message ? error.message : 'The recording could not be started.'
}

interface Track {
  kind: 'camera' | 'screen'
  stream: MediaStream
}

export interface RecordingSession {
  /** What is being recorded, to look at while it is. */
  tracks: readonly Track[]
  /** Calls back when somebody stops sharing in the browser's own bar. */
  onEnded: (listener: () => void) => void
  start: () => void
  finish: () => Promise<{ kind: Track['kind']; file: File }[]>
  close: () => void
}

/** Asks for the devices. Recording begins with `start`. */
export async function openRecording(source: RecordSource, facing: 'user' | 'environment' = 'user'): Promise<RecordingSession> {
  const streams: MediaStream[] = []
  const context = new AudioContext()
  const close = () => {
    for (const stream of streams) for (const track of stream.getTracks()) track.stop()
    if (context.state !== 'closed') void context.close().catch(() => undefined)
  }
  try {
    const tracks: Track[] = []
    // The screen first: the browser only asks for it right after a click.
    if (source !== 'camera') {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true })
      streams.push(screen)
      tracks.push({ kind: 'screen', stream: screen })
    }
    const sound = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    if (source !== 'screen') {
      const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: sound })
      streams.push(camera)
      tracks.unshift({ kind: 'camera', stream: camera })
    } else {
      // A screen can be recorded without a microphone as well.
      const voice = await navigator.mediaDevices.getUserMedia({ audio: sound }).catch(() => null)
      if (voice) {
        streams.push(voice)
        const [screen] = tracks
        const mixed = context.createMediaStreamDestination()
        for (const stream of [voice, screen.stream]) if (stream.getAudioTracks().length > 0) context.createMediaStreamSource(stream).connect(mixed)
        void context.resume().catch(() => undefined)
        tracks[0] = { kind: 'screen', stream: new MediaStream([...screen.stream.getVideoTracks(), ...mixed.stream.getAudioTracks()]) }
      }
    }
    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format))
    const recorders = tracks.map(({ kind, stream }) => {
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 })
      const parts: Blob[] = []
      recorder.ondataavailable = ({ data }) => {
        if (data.size > 0) parts.push(data)
      }
      const stopped = new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve(), { once: true }))
      return { kind, recorder, parts, stopped }
    })
    return {
      tracks,
      onEnded: (listener) => {
        for (const stream of streams) for (const track of stream.getVideoTracks()) track.addEventListener('ended', listener, { once: true })
      },
      start: () => recorders.forEach(({ recorder }) => recorder.start(1000)),
      finish: async () => {
        for (const { recorder } of recorders) if (recorder.state !== 'inactive') recorder.stop()
        await Promise.all(recorders.map(({ recorder, parts, stopped }) => (recorder.state === 'inactive' && parts.length > 0 ? Promise.race([stopped, new Promise((resolve) => setTimeout(resolve, 1500))]) : stopped)))
        close()
        return Promise.all(recorders.map(async ({ kind, recorder, parts }) => ({ kind, file: await finished(new Blob(parts, { type: recorder.mimeType }), kind === 'camera' ? 'Camera recording' : 'Screen recording') })))
      },
      close: () => {
        for (const { recorder } of recorders) if (recorder.state !== 'inactive') recorder.stop()
        close()
      },
    }
  } catch (error) {
    close()
    throw error
  }
}

/** Browsers write recordings without their length, which makes them impossible to search. Packing them again adds it. */
async function finished(recording: Blob, name: string): Promise<File> {
  const mp4 = recording.type.includes('mp4')
  const fileName = `${name}.${mp4 ? 'mp4' : 'webm'}`
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, WebMOutputFormat } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(recording), formats: ALL_FORMATS })
  try {
    const target = new BufferTarget()
    const conversion = await Conversion.init({ input, output: new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target }) })
    await conversion.execute()
    if (target.buffer) return new File([target.buffer], fileName, { type: mp4 ? 'video/mp4' : 'video/webm' })
  } catch (error) {
    console.warn('The recording is kept as it came', error)
  } finally {
    input.dispose()
  }
  return new File([recording], fileName, { type: recording.type })
}

/** Puts recordings at the playhead, or into a new project of their shape when `projectId` is null. The camera lies round in a corner of the screen it belongs to. */
export async function placeRecordings(recordings: readonly { kind: Track['kind']; file: File }[], frame: number, projectId: string | null): Promise<boolean> {
  const { notify } = useEditorStore.getState()
  const assets: { kind: Track['kind']; asset: VideoAsset }[] = []
  for (const { kind, file } of recordings) {
    const result = await importVideoFile(file)
    if (!result.ok) {
      notify('error', `The recording could not be added: ${result.error}`)
      return false
    }
    assets.push({ kind, asset: result.asset })
  }
  if (projectId === null) {
    const { width, height } = (assets.find(({ kind }) => kind === 'screen') ?? assets[0]).asset
    await startNewProject(createProject({ name: 'Recording', ...(height > width ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }) }))
    useEditorStore.getState().setWelcomeOpen(false)
  }
  const store = useProjectStore.getState()
  if (projectId !== null && store.project.id !== projectId) {
    notify('info', 'Another project was opened meanwhile, so the recording was not added.')
    return false
  }
  const ids: string[] = []
  // The screen goes first, so that the camera lies on top.
  for (const { kind, asset } of [...assets].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'screen' ? -1 : 1))) {
    const layer = store.addVideoLayer(asset, frame)
    ids.push(layer.id)
    if (kind !== 'camera' || assets.length === 1) continue
    const { width, height } = store.project
    const side = Math.min(width, height) * 0.3
    const scale = side / Math.min(asset.width, asset.height)
    const size = { width: asset.width * scale, height: asset.height * scale }
    const crop = cropToAspect(size.width, size.height, 1, 1)
    const at = layerBounds({ ...layer, ...size, x: 0, y: 0, scale: 1, rotation: 0, crop })
    const gap = Math.min(width, height) * 0.04
    store.updateLayer(layer.id, { ...size, crop, scale: 1, x: width - gap - (at.x + at.width), y: height - gap - (at.y + at.height) })
  }
  useSelectionStore.getState().setSelection(ids.slice(-1))
  useEditorStore.getState().setTool('select')
  return true
}
