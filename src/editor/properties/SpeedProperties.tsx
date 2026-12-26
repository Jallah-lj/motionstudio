import { Icons } from '../../components/icons'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { RAMP_PRESETS, rateAt } from '../../engine/clip-timing'
import { layerEnd } from '../../engine/layer-transitions'
import { LIMITS } from '../../engine/types'
import type { LayerPatch, VideoLayer } from '../../engine/types'
import { freezeAtPlayhead, reverseVideo, setClipSpeed, setSpeedCurve, trimWithRipple } from '../../services/clip-editing'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Row } from './rows'
import { CurvePresets, SpeedCurve } from './SpeedCurve'
import styles from './PropertiesPanel.module.css'

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4]
const trimZeros = (value: number) => String(Math.round(value * 100) / 100)

/** Speed, speed curves, playing backwards and holding a picture. */
export function SpeedProperties({ layer, onUpdate }: { layer: VideoLayer; onUpdate: (patch: LayerPatch) => void }) {
  const fps = useProjectStore((state) => state.project.fps)
  const duration = useProjectStore((state) => selectActiveScene(state).durationFrames)
  const frame = useEditorStore((state) => state.currentFrame)
  const end = layerEnd(layer, duration)
  const seconds = (end - layer.inFrame) / fps
  const { ramp } = layer
  const inside = frame >= layer.inFrame && frame < end

  if (layer.still) {
    return (
      <Section id="speed" title="Freeze frame">
        <Row label="Hold for">
          <NumberField label="s" value={seconds} min={1 / fps} max={LIMITS.maxDurationFrames / fps} decimals={2} onCommit={(value) => trimWithRipple(layer.id, 'end', Math.round(value * fps) - (end - layer.inFrame))} testId="hold-seconds" />
          <span className={styles.hint}>What follows moves along</span>
        </Row>
      </Section>
    )
  }

  const slow = ramp ? ramp.points.some(({ speed }) => speed < 1) : layer.speed < 1
  return (
    <Section id="speed" title="Speed">
      <div className={styles.segmented} role="radiogroup" aria-label="Kind of speed" style={{ marginBottom: 12 }}>
        <button type="button" role="radio" aria-checked={!ramp} data-active={!ramp || undefined} onClick={() => ramp && setSpeedCurve(layer.id, null)} data-testid="speed-even">
          Even
        </button>
        <button type="button" role="radio" aria-checked={ramp !== undefined} data-active={ramp ? '' : undefined} onClick={() => !ramp && setSpeedCurve(layer.id, RAMP_PRESETS[0].points)} data-testid="speed-ramp">
          Curve
        </button>
      </div>
      {ramp ? (
        <>
          <SpeedCurve
            points={ramp.points}
            playhead={inside ? Math.min(1, Math.max(0, (frame - layer.startFrame) / ramp.frames)) : null}
            onChange={(points, dragging) => setSpeedCurve(layer.id, points, dragging ? `ramp-${layer.id}` : undefined)}
          />
          <p className={styles.note} data-testid="ramp-length">
            {inside ? `${trimZeros(rateAt(layer, frame))}× at the playhead. ` : ''}The clip now lasts {seconds.toFixed(1)} s.
          </p>
          <CurvePresets points={ramp.points} onChoose={(points) => setSpeedCurve(layer.id, points)} />
        </>
      ) : (
        <>
          <div className={styles.chips} role="group" aria-label="Speed">
            {SPEEDS.map((speed) => (
              <button key={speed} type="button" aria-pressed={layer.speed === speed} onClick={() => setClipSpeed(layer.id, speed)} data-testid={`speed-${speed}`}>
                {speed}×
              </button>
            ))}
          </div>
          <Row label="Exact">
            <NumberField label="×" value={layer.speed} min={LIMITS.minSpeed} max={LIMITS.maxSpeed} decimals={2} onCommit={(speed) => setClipSpeed(layer.id, speed)} testId="prop-speed" />
            <span className={styles.hint}>{layer.speed < 1 ? 'Slow motion' : layer.speed > 1 ? 'Faster' : 'Normal'}</span>
          </Row>
        </>
      )}
      {slow && (
        <label className={styles.check}>
          <input type="checkbox" checked={layer.smooth} disabled={layer.reversed} onChange={(event) => onUpdate({ smooth: event.target.checked })} data-testid="prop-smooth" />
          <span>
            Smooth slow motion
            <small>{layer.reversed ? 'Not available while the clip plays backwards' : 'Blends the pictures in the exported video'}</small>
          </span>
        </label>
      )}
      <div className={styles.pair}>
        <button type="button" className={styles.actionButton} aria-pressed={layer.reversed === true} onClick={() => reverseVideo(layer.id)} data-testid="reverse-video">
          <Icons.Reverse /> {layer.reversed ? 'Plays backwards' : 'Reverse'}
        </button>
        <button type="button" className={styles.actionButton} title="Holds the picture at the playhead for two seconds" onClick={() => freezeAtPlayhead(layer.id)} data-testid="freeze-frame">
          <Icons.Freeze /> Freeze frame
        </button>
      </div>
    </Section>
  )
}
