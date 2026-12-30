import { Pause, Play } from 'lucide-react'
import { useMemo, useState } from 'react'
import { photoSlots } from '../../engine/picture-frames'
import { TEMPLATE_CATEGORIES } from '../../engine/templates'
import type { ProjectTemplate } from '../../engine/templates'
import { Modal } from '../ui/Modal'
import { useGalleryPlayback } from './gallery-playback'
import { TemplatePoster } from './TemplatePoster'
import styles from './TemplateDetails.module.css'

/** A template at full length and large, before it is opened. */
export function TemplateDetails({ template, onUse, onClose }: { template: ProjectTemplate; onUse: () => void; onClose: () => void }) {
  const [playing, setPlaying] = useState(useGalleryPlayback())
  const project = useMemo(() => template.create(), [template])
  const [scene] = project.scenes
  const photos = photoSlots(scene.layers).length
  const facts = [
    ['Size', `${project.width} × ${project.height}`],
    ['Length', `${(scene.durationFrames / project.fps).toFixed(1).replace('.0', '')} seconds`],
    ['Your photos or videos', photos || 'None needed'],
    ['Layers you can edit', scene.layers.length],
    ['Kind', TEMPLATE_CATEGORIES.find(({ id }) => id === template.category)?.label],
  ]
  return (
    <Modal title={template.name} onClose={onClose} testId="template-details" size="wide">
      <div className={styles.details} data-wide={project.width > project.height || undefined}>
        <div className={styles.picture}>
          <TemplatePoster template={template} playing={playing ? 'focused' : 'paused'} size={960} />
          <button type="button" className={styles.play} onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
        </div>
        <div className={styles.about}>
          <p>{template.description}</p>
          <dl>
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className={styles.use} onClick={onUse} data-testid="template-use">
            Use this template
          </button>
        </div>
      </div>
    </Modal>
  )
}
