import { Icons } from '../../components/icons'
import type { Layer } from '../../engine/types'
import { useSectionStore } from '../../stores/section-store'
import type { PropertyPart } from '../../stores/section-store'
import styles from './PropertiesPanel.module.css'

const PARTS = {
  text: { name: 'Text', icon: Icons.Text },
  basic: { name: 'Basic', icon: Icons.Adjust },
  speed: { name: 'Speed', icon: Icons.Speed },
  audio: { name: 'Audio', icon: Icons.Sound },
  look: { name: 'Look', icon: Icons.Look },
  retouch: { name: 'Retouch', icon: Icons.Retouch },
  cutout: { name: 'Cut out', icon: Icons.CutOut },
  motion: { name: 'Motion', icon: Icons.Curve },
} as const satisfies Record<PropertyPart, { name: string; icon: unknown }>

/** Switches between the parts of the properties. */
export function SectionTabs({ layer, part, parts }: { layer: Layer; part: PropertyPart; parts: readonly PropertyPart[] }) {
  const setPart = useSectionStore((state) => state.setPart)
  return (
    <nav className={styles.tabs} aria-label="Parts of the properties">
      {parts.map((id) => {
        const { name, icon: Glyph } = PARTS[id]
        return (
          <button key={id} type="button" aria-current={part === id || undefined} onClick={() => setPart(layer.type, id)} data-testid={`part-${id}`}>
            <Glyph />
            {name}
          </button>
        )
      })}
    </nav>
  )
}
