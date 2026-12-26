import { memo, useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { PEAKS_PER_SECOND, waveformPeaks } from '../../audio/audio-buffers'
import { applyClipPatch, clipEndFrame, trimClipStart } from '../../engine/audio-operations'
import type { AudioClip, AudioClipPatch } from '../../engine/types'
import { useAudioBuffer } from '../../hooks/useAudioBuffer'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { useThemeStore } from '../../stores/theme-store'
import { Icons } from '../icons'
import styles from './BottomTimeline.module.css'
import { useTimelineDrag } from './useTimelineDrag'
import { VolumeLine } from './VolumeLine'

interface AudioRowProps {
  clip: AudioClip
  fps: number
  durationFrames: number
  onScrubStart: (event: ReactPointerEvent<HTMLDivElement>) => void
  onScrubMove: (event: ReactPointerEvent<HTMLDivElement>) => void
}

/** One sound on the timeline: drag it to move, drag its ends to trim. */
export function AudioRow({ clip, fps, durationFrames, onScrubStart, onScrubMove }: AudioRowProps) {
  const asset = useProjectStore((state) => state.project.audioAssets.find((candidate) => candidate.id === clip.assetId))
  const updateAudioClip = useProjectStore((state) => state.updateAudioClip)
  const selected = useSelectionStore((state) => state.selectedAudioId === clip.id)
  const selectAudio = useSelectionStore((state) => state.selectAudio)
  const buffer = useAudioBuffer(asset)
  const scale = useEditorStore((state) => state.timelineScale)

  const patchFor = (mode: 'move' | 'start' | 'end', delta: number): AudioClipPatch => {
    if (mode === 'move') return { startFrame: Math.min(clip.startFrame + delta, durationFrames - 1) }
    return mode === 'start' ? trimClipStart(clip, delta, fps) : { duration: clip.duration + delta / fps }
  }
  const { mode, delta, handlers } = useTimelineDrag<'move' | 'start' | 'end'>(
    clip.id,
    () => selectAudio(clip.id),
    (dropped, frames) => updateAudioClip(clip.id, patchFor(dropped, frames)),
    (dragged) => (dragged === 'end' ? [Math.round(clipEndFrame(clip, fps))] : [clip.startFrame]),
  )
  const shown = mode && asset ? applyClipPatch(clip, patchFor(mode, delta), asset.durationSeconds) : clip
  const width = Math.max(4, shown.duration * fps * scale)

  return (
    <div className={styles.rowContents} data-kind="audio" data-selected={selected || undefined}>
      <div className={styles.rowLabel}>
        <button
          type="button"
          className={styles.muteButton}
          aria-label={clip.muted ? `Unmute ${clip.name}` : `Mute ${clip.name}`}
          aria-pressed={clip.muted}
          onClick={() => updateAudioClip(clip.id, { muted: !clip.muted })}
          data-testid="audio-mute"
        >
          {clip.muted ? <Icons.SoundOff /> : <Icons.Sound />}
        </button>
        <button type="button" className={styles.rowName} onClick={() => selectAudio(clip.id)} data-testid="audio-row">
          {clip.name}
        </button>
      </div>
      <div className={`${styles.track} ${styles.audioTrack}`} style={{ width: durationFrames * scale }} onPointerDown={onScrubStart} onPointerMove={onScrubMove}>
        <div
          className={styles.clip}
          style={{ left: shown.startFrame * scale, width }}
          data-muted={clip.muted || undefined}
          data-dragging={mode ? '' : undefined}
          data-testid="audio-clip"
          data-start={shown.startFrame}
          data-duration={shown.duration.toFixed(3)}
          {...handlers('move')}
        >
          {buffer && <Waveform buffer={buffer} offset={shown.offset} duration={shown.duration} />}
          {(selected || clip.levels) && <VolumeLine clip={shown} editable={selected} />}
          <div className={styles.trimHandle} style={{ left: 0 }} data-testid="audio-trim-start" {...handlers('start')} />
          <div className={styles.trimHandle} style={{ right: 0 }} data-testid="audio-trim-end" {...handlers('end')} />
        </div>
      </div>
    </div>
  )
}

const WAVE_HEIGHT = 48
const MAX_COLUMNS = 4000

const Waveform = memo(function Waveform({ buffer, offset, duration }: { buffer: AudioBuffer; offset: number; duration: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useThemeStore((state) => state.theme)
  const count = Math.max(1, Math.round(duration * PEAKS_PER_SECOND))
  const columns = Math.min(count, MAX_COLUMNS)

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d')
    if (!context) return
    const peaks = waveformPeaks(buffer)
    const first = Math.round(offset * PEAKS_PER_SECOND)
    context.clearRect(0, 0, columns * 2, WAVE_HEIGHT)
    context.fillStyle = getComputedStyle(context.canvas).color
    for (let column = 0; column < columns; column += 1) {
      let peak = 0
      const from = first + Math.floor((column * count) / columns)
      const to = first + Math.ceil(((column + 1) * count) / columns)
      for (let i = from; i < to; i += 1) peak = Math.max(peak, peaks[i] ?? 0)
      const height = Math.max(1, Math.min(1, peak) * WAVE_HEIGHT * 0.9)
      context.fillRect(column * 2, (WAVE_HEIGHT - height) / 2, 1.4, height)
    }
  }, [buffer, offset, count, columns, theme])

  return <canvas ref={canvasRef} className={styles.wave} width={columns * 2} height={WAVE_HEIGHT} aria-hidden="true" />
})
