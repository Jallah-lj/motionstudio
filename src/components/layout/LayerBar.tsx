import { useEffect } from 'react'
import { transitionLengths } from '../../engine/layer-transitions'
import type { Layer } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { rippleDropFrame, rippleTrimRange } from '../../engine/ripple-operations'
import { followsMagnet, moveWithRipple, trimWithRipple } from '../../services/clip-editing'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useTimelineStore } from '../../stores/timeline-store'
import { useSelectionStore } from '../../stores/selection-store'
import { clamp } from '../../utils/math'
import styles from './BottomTimeline.module.css'
import { ClipThumbnails } from './ClipThumbnails'
import { Icons } from '../icons'
import { RampLine } from './RampLine'
import type { TimelineView } from './timeline-scale'
import { useTimelineDrag } from './useTimelineDrag'

/** Where a dragged clip would be inserted between the others, or null when it is the only one. */
const dropPlace = (layer: Layer, delta: number) => rippleDropFrame(selectActiveScene(useProjectStore.getState()), layer.id, delta, useProjectStore.getState().project)

/** The time a layer is on screen. Drag it to move the layer in time, or drag either end to trim it. */
export function LayerBar({ layer, durationFrames, view }: { layer: Layer; durationFrames: number; view: TimelineView }) {
  const scale = useEditorStore((state) => state.timelineScale)
  const fps = useProjectStore((state) => state.project.fps)
  const video = useProjectStore((state) => (layer.type === 'video' ? state.project.videoAssets.find((asset) => asset.id === layer.assetId) : undefined))
  const image = useProjectStore((state) => (layer.type === 'image' ? state.project.assets.find((asset) => asset.id === layer.assetId) : undefined))
  const updateLayer = useProjectStore((state) => state.updateLayer)
  const shiftLayer = useProjectStore((state) => state.shiftLayer)
  const select = useSelectionStore((state) => state.select)

  const range = (mode: 'start' | 'end' | 'move' | null, delta: number) => {
    const end = Math.min(layer.outFrame ?? durationFrames, durationFrames)
    const start = Math.min(layer.inFrame, end - 1)
    if (mode && mode !== 'move' && followsMagnet(layer)) {
      // The others make room, so only the video itself is a limit.
      const { least, most } = rippleTrimRange(selectActiveScene(useProjectStore.getState()), layer, mode, useProjectStore.getState().project)
      const by = clamp(delta, least, most)
      return mode === 'start' ? { start: start + Math.max(by, -start), end } : { start, end: end + by }
    }
    if (mode === 'move') {
      const moved = clamp(delta, -start, durationFrames - 1 - start)
      return { start: start + moved, end: layer.outFrame === null && moved > 0 ? end : Math.min(end + moved, durationFrames) }
    }
    return {
      start: mode === 'start' ? clamp(start + delta, 0, end - 1) : start,
      end: mode === 'end' ? clamp(end + delta, start + 1, durationFrames) : end,
    }
  }
  const { mode, delta, handlers } = useTimelineDrag<'start' | 'end' | 'move'>(
    layer.id,
    () => select(layer.id),
    (dropped, frames) => {
      if (followsMagnet(layer)) {
        if (dropped !== 'move') {
          const kept = range(dropped, frames)
          trimWithRipple(layer.id, dropped, frames)
          // Trimmed at its start, the clip moves back to where it began.
          const place = dropped === 'start' ? range(null, 0).start : kept.end - 1
          return useEditorStore.getState().setFrame(place, selectActiveScene(useProjectStore.getState()).durationFrames)
        }
        if (dropPlace(layer, frames) !== null) return moveWithRipple(layer.id, frames)
      }
      if (dropped === 'move') return shiftLayer(layer.id, frames)
      const next = range(dropped, frames)
      // Reaching the end means "until the scene ends", even if the scene gets longer later.
      updateLayer(layer.id, dropped === 'start' ? { inFrame: next.start } : { outFrame: next.end >= durationFrames ? null : next.end })
    },
    (dragged) => {
      const { start, end } = range(null, 0)
      return dragged === 'start' ? [start] : dragged === 'end' ? [end] : [start, end]
    },
    (dragged, frames) => (dragged === 'move' && followsMagnet(layer) ? dropPlace(layer, frames) : null),
  )
  const { start, end } = range(mode, delta)
  // While an end is dragged, the canvas shows the picture right at the cut.
  const trimming = (mode === 'start' || mode === 'end') && delta !== 0
  useEffect(() => {
    if (!trimming) return
    const { setFrame, setPlaying } = useEditorStore.getState()
    setPlaying(false)
    useTimelineStore.getState().setTrimming({ id: layer.id, inFrame: start, outFrame: end })
    setFrame(mode === 'start' ? start : end - 1, Math.max(durationFrames, end))
  }, [trimming, mode, start, end, layer.id, durationFrames])
  useEffect(() => {
    if (trimming) return () => useTimelineStore.getState().setTrimming(null)
  }, [trimming])
  const duration = ((end - start) / fps).toFixed(2) + 's'
  const lengths = transitionLengths({ ...layer, inFrame: start, outFrame: end }, durationFrames)

  return (
    <>
      <div
        className={styles.trackBar}
        data-dragging={mode ? '' : undefined}
        data-timing={layer.type === 'video' && (layer.still || layer.reversed || layer.ramp) ? '' : undefined}
        style={{ left: start * scale, width: (end - start) * scale, backgroundImage: image && `url(${image.dataUrl})` }}
        data-media={video || image ? '' : undefined}
        title={layer.name + ' · ' + duration + (layer.locked ? ' · Locked' : ' · Drag to move')}
        data-testid="layer-bar"
        data-in={start}
        data-out={end}
        {...(layer.locked ? {} : handlers('move'))}
      >
        {layer.type === 'video' && video && (
          <ClipThumbnails layer={mode === 'move' ? { ...layer, inFrame: layer.inFrame + start - range(null, 0).start, startFrame: layer.startFrame + start - range(null, 0).start } : { ...layer, inFrame: Math.min(layer.inFrame, start) }} asset={video} fps={fps} scale={scale} start={start} end={end} view={view} />
        )}
        {(end - start) * scale > 50 && (
          <span className={styles.clipName}>
            {layer.type === 'video' && layer.still && <Icons.Freeze size={13} />}
            {layer.type === 'video' && layer.reversed && <Icons.Reverse size={13} />}
            <span>{layer.name}</span>
            {(end - start) * scale > 120 && <small>{duration}</small>}
          </span>
        )}
        {layer.type === 'video' && layer.ramp && <RampLine ramp={layer.ramp} left={(layer.startFrame - layer.inFrame) * scale} width={layer.ramp.frames * scale} />}
        {(['enter', 'exit'] as const).map((side) => layer[side] && <span key={side} className={styles.transitionMark} data-side={side} style={{ width: lengths[side] * scale }} data-testid={`transition-mark-${side}`} />)}
      </div>
      {!layer.locked && (
        <>
          <div className={styles.trimHandle} style={{ left: start * scale }} title="Drag to change when this layer appears" data-testid="layer-trim-start" {...handlers('start')} />
          <div className={styles.trimHandle} style={{ left: end * scale - 6 }} title="Drag to change when this layer disappears" data-testid="layer-trim-end" {...handlers('end')} />
        </>
      )}
    </>
  )
}
