import { useEffect, useState } from 'react'
import { Section } from '../../components/ui/Section'
import type { VideoLayer } from '../../engine/types'
import { canFollowSubject, cancelSteering, followSubject, STEADINESS, steadyVideo } from '../../services/steer-video'
import type { Steadiness } from '../../services/steer-video'
import { useProjectStore } from '../../stores/project-store'
import styles from './PropertiesPanel.module.css'

/** Against shaking hands, and for keeping somebody in view of a narrow frame. */
export function SteadyProperties({ layer }: { layer: VideoLayer }) {
  const project = useProjectStore((state) => state.project)
  const changeLayer = useProjectStore((state) => state.changeLayer)
  const [progress, setProgress] = useState<number | null>(null)
  const [how, setHow] = useState<Steadiness>('normal')
  useEffect(() => () => cancelSteering(), [])
  const { steer } = layer
  const follows = canFollowSubject(layer, project)
  const off = () => changeLayer(layer.id, (one) => ({ ...one, steer: undefined }))

  return (
    <Section id="steady" title="Camera">
      {progress !== null ? (
        <div role="status" data-testid="steer-progress">
          <progress value={progress} max={1} aria-label="Progress" style={{ width: '100%' }} />
          <p className={styles.note}>Looking at every picture… {Math.round(progress * 100)}%</p>
          <button type="button" className={styles.actionButton} onClick={cancelSteering}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <p className={styles.note}>{steer?.kind === 'steady' ? `Steadied. The picture is ${Math.round((steer.zoom - 1) * 100)}% larger to hide its edges.` : 'Takes the shake out of a clip filmed by hand.'}</p>
          <div className={styles.segmented} role="radiogroup" aria-label="How steady" style={{ marginBottom: 10 }}>
            {STEADINESS.map(({ id, name }) => (
              <button key={id} type="button" role="radio" aria-checked={how === id} data-active={how === id || undefined} onClick={() => setHow(id)} data-testid={`steady-${id}`}>
                {name}
              </button>
            ))}
          </div>
          <div className={styles.pair}>
            <button type="button" className={styles.actionButton} onClick={() => void steadyVideo(layer.id, how, setProgress)} data-testid="steady-start">
              {steer?.kind === 'steady' ? 'Steady again' : 'Steady the camera'}
            </button>
            <button type="button" className={styles.actionButton} disabled={!follows && steer?.kind !== 'subject'} title={follows ? 'Moves the clip inside its frame, so that what matters stays in the middle' : 'The whole clip is in view already. This is for clips whose sides are cut off.'} onClick={() => void followSubject(layer.id, setProgress)} data-testid="steer-subject">
              Keep the subject in view
            </button>
          </div>
          {steer && (
            <button type="button" className={styles.actionButton} style={{ marginTop: 8 }} onClick={off} data-testid="steer-off">
              {steer.kind === 'steady' ? 'Back to the original movement' : 'Stop following'}
            </button>
          )}
        </>
      )}
    </Section>
  )
}
