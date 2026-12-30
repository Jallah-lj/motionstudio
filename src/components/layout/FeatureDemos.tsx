import type { ProjectTemplate } from '../../engine/templates'
import type { PreviewMode } from './preview-clock'
import { TemplatePoster } from './TemplatePoster'
import styles from './Showcase.module.css'

/** What each one shows is a template that really opens, so nothing here promises more than the editor does. */
const DEMOS = [
  { id: 'rolling-words', title: 'Words with timing', text: 'Letters, words and lines that arrive on their own beat, with curves you can bend.' },
  { id: 'floating-dashboard', title: 'Screens with depth', text: 'Tilt any group in space. It keeps its perspective, its shadow and every keyframe.' },
  { id: 'quarter-results', title: 'Figures that make a point', text: 'Bars, counters and lines built from plain shapes. Change a number, keep the movement.' },
  { id: 'solar-system', title: 'Ideas that explain themselves', text: 'Follow a path, loop it, slow it down. Good for lessons and for how it works.' },
] as const
export type DemoId = (typeof DEMOS)[number]['id']

interface FeatureDemosProps {
  templates: readonly ProjectTemplate[]
  busy: boolean
  playback: (id: string) => PreviewMode
  onOpen: (template: ProjectTemplate) => void
  hover: (id: string) => object
}

export function FeatureDemos({ templates, busy, playback, onOpen, hover }: FeatureDemosProps) {
  return (
    <div className={styles.demos}>
      {DEMOS.map(({ id, title, text }) => {
        const template = templates.find((item) => item.id === id)
        return template && (
          <button key={id} type="button" className={styles.demo} disabled={busy} onClick={() => onOpen(template)} {...hover(`demo-${id}`)} data-testid={`demo-${id}`}>
            <TemplatePoster template={template} playing={playback(`demo-${id}`)} size={720} />
            <strong>{title}</strong>
            <span>{text}</span>
          </button>
        )
      })}
    </div>
  )
}
