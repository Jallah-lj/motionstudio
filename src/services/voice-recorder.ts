/** Records the microphone. Nothing leaves the device: the result is an ordinary sound in the project. */

/** Speech for a short video; also keeps a forgotten recording from filling the storage. */
export const MAX_RECORDING_SECONDS = 10 * 60

/** Most compatible first: every browser can play an MP4 made elsewhere, not every one a WebM. */
const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']

export interface VoiceRecording {
  /** Loudness right now, 0..1. */
  level: () => number
  /** Ends the recording and returns it. */
  finish: () => Promise<File>
  cancel: () => void
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'MotionStudio may not use the microphone. Allow it in your browser’s or phone’s settings for this site, then try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is busy. Close other apps that use it, such as a call, and try again.'
  return 'The recording could not be started.'
}

/** Asks for the microphone and resolves once sound is being recorded. */
export async function startRecording(name: string): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  const context = typeof AudioContext === 'undefined' ? null : new AudioContext()
  const release = () => {
    for (const track of stream.getTracks()) track.stop()
    void context?.close().catch(() => undefined)
  }
  try {
    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format))
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 96_000 })
    const parts: Blob[] = []
    recorder.ondataavailable = ({ data }) => {
      if (data.size > 0) parts.push(data)
    }
    const stopped = new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve(), { once: true }))
    const started = new Promise<void>((resolve, reject) => {
      recorder.addEventListener('start', () => resolve(), { once: true })
      recorder.addEventListener('error', () => reject(new Error('The recording stopped unexpectedly.')), { once: true })
    })
    const analyser = context?.createAnalyser()
    if (context && analyser) {
      analyser.fftSize = 512
      context.createMediaStreamSource(stream).connect(analyser)
      void context.resume().catch(() => undefined)
    }
    const samples = new Float32Array(analyser?.fftSize ?? 0)
    recorder.start()
    await started
    return {
      level: () => {
        analyser?.getFloatTimeDomainData(samples)
        return Math.min(1, samples.reduce((loudest, sample) => Math.max(loudest, Math.abs(sample)), 0) * 1.6)
      },
      finish: async () => {
        // The microphone may already have been unplugged, which ends the recording by itself.
        if (recorder.state !== 'inactive') recorder.stop()
        await stopped
        release()
        return new File(parts, name, { type: recorder.mimeType })
      },
      cancel: () => {
        if (recorder.state !== 'inactive') recorder.stop()
        release()
      },
    }
  } catch (error) {
    release()
    throw error
  }
}
