import { useState } from 'react'
import sample from '../../assets/samples/ocean.webp'
import { TemplatePreview } from '../../components/layout/TemplatePreview'
import { MotionPreview } from '../../components/ui/MotionPreview'
import { Section } from '../../components/ui/Section'
import { ANIMATION_STAGE, animationPreview, PREVIEW_FPS } from '../../engine/preset-previews'
import { ANIMATION_CATEGORIES, animationSpan, animationSupports, PRO_ANIMATIONS } from '../../engine/pro-animations'
import type { AnimationCategory, ProAnimation } from '../../engine/pro-animations'
import { createLayer, createProject } from '../../engine/project-factory'
import type { Layer } from '../../engine/types'
import { playPath } from '../../services/motion-tools'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import panel from './PropertiesPanel.module.css'
import styles from './ProAnimations.module.css'
import { MotionSample } from './TextFormatProperties'

const PREVIEWS = new Map(PRO_ANIMATIONS.filter((item) => !item.words && !item.fire).map((item) => [item.id, animationPreview(item)]))
const PICTURE = [sample]
/** Enough of a long move to see what it does. */
const SHOWN_SECONDS = 4

/** Fire can only be shown by the renderer that draws it. */
const BURNING = {
  posterFrame: 20,
  create: () => {
    const project = createProject({ width: 480, height: 300 })
    const [scene] = project.scenes
    const card = { ...createLayer('rectangle', { name: 'Card', x: 150, y: 140, width: 180, height: 120 }), fill: '#3a2a1c', cornerRadius: 14, fire: { height: 120, heat: 70, color: '#ff7a1a' } } as Layer
    return { ...project, scenes: [{ ...scene, background: '#17130e', durationFrames: 90, layers: [card] }] }
  },
}

function Preview({ animation }: { animation: ProAnimation }) {
  const { words, fire, id } = animation
  if (words) return <MotionSample kind={words.kind} by={words.by} order={words.order} />
  if (fire) return <TemplatePreview template={BURNING} playing size={200} />
  const { layer, durationFrames, stillFrame } = PREVIEWS.get(id)!
  return <MotionPreview layers={[layer]} {...ANIMATION_STAGE} fps={PREVIEW_FPS} durationFrames={durationFrames} stillFrame={stillFrame} pictures={PICTURE} fill />
}

/** Finished moves. One click puts it on everything selected and plays it. */
export function ProAnimations({ layers }: { layers: Layer[] }) {
  const apply = useProjectStore((state) => state.applyProAnimation)
  const [chosen, setCategory] = useState<AnimationCategory>('in')
  const fits = (id: AnimationCategory) => PRO_ANIMATIONS.some((item) => item.category === id && layers.some((layer) => animationSupports(layer, item)))
  const categories = ANIMATION_CATEGORIES.filter(({ id }) => fits(id))
  const category = categories.find(({ id }) => id === chosen) ?? categories[0]

  const use = (animation: ProAnimation) => {
    const project = useProjectStore.getState()
    const { currentFrame } = useEditorStore.getState()
    apply(layers.map(({ id }) => id), animation, currentFrame)
    const { fps } = project.project
    const spans = layers.map((layer) => animationSpan(layer, animation, { frame: currentFrame, fps, durationFrames: selectActiveScene(project).durationFrames, canvasWidth: 0, canvasHeight: 0 }))
    const from = Math.min(...spans.map((span) => span.from))
    playPath(from, Math.min(from + SHOWN_SECONDS * fps, Math.max(...spans.map((span) => span.to))))
  }

  return (
    <Section id="pro-animations" title={`Pro animations (${PRO_ANIMATIONS.length})`}>
      <div className={panel.chips} role="group" aria-label="Kinds of animation">
        {categories.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={id === category.id} onClick={() => setCategory(id)} data-testid={`animations-${id}`}>
            {label}
          </button>
        ))}
      </div>
      <p className={styles.hint}>{category.hint}</p>
      <div className={styles.grid} role="group" aria-label={category.label}>
        {PRO_ANIMATIONS.filter((item) => item.category === category.id).map((item) => (
          <button key={item.id} type="button" disabled={!layers.some((layer) => animationSupports(layer, item))} onClick={() => use(item)} data-testid={`animation-${item.id}`}>
            <span className={styles.stage}>
              <Preview animation={item} />
            </span>
            {item.label}
          </button>
        ))}
      </div>
    </Section>
  )
}
