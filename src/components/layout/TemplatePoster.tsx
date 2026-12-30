import { useEffect, useMemo, useState } from 'react'
import type { ProjectTemplate } from '../../engine/templates'
import type { Project } from '../../engine/types'
import { useOnScreen } from '../../hooks/useOnScreen'
import { fitWords } from '../../services/fit-words'
import { withSamples } from './sample-pictures'
import type { PreviewMode } from './preview-clock'
import { TemplatePreview } from './TemplatePreview'
import styles from './WelcomeDialog.module.css'

/** A template with example pictures in its photo spots, drawn while it can be seen. */
export function TemplatePoster({ template, playing, size = 480 }: { template: ProjectTemplate; playing: PreviewMode; size?: number }) {
  const [ref, onScreen] = useOnScreen<HTMLSpanElement>()
  const plain = useMemo(() => template.create(), [template])
  const [ready, setReady] = useState<Project | null>(null)
  useEffect(() => {
    if (!onScreen || ready) return
    let active = true
    void fitWords(plain).then((project) => active && setReady(withSamples(project, template.samples)))
    return () => {
      active = false
    }
  }, [onScreen, ready, plain, template])
  const preview = useMemo(() => ready && { posterFrame: template.posterFrame, create: () => ready }, [ready, template])
  return (
    <span ref={ref} className={styles.poster} data-wide={plain.width > plain.height || undefined} style={{ aspectRatio: `${plain.width} / ${plain.height}`, background: plain.scenes[0].background }}>
      {onScreen && preview && <TemplatePreview template={preview} size={size} playing={playing} />}
    </span>
  )
}
