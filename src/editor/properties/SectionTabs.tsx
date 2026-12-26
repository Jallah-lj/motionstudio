import { useEffect, useRef, useState } from 'react'
import type { Layer } from '../../engine/types'
import { showSection } from '../../services/show-section'
import styles from './PropertiesPanel.module.css'

/** Each tab goes to the first section of its part of the panel; the names match the order below. */
function tabsFor(layers: readonly Layer[]): { section: string; name: string }[] {
  if (layers.length !== 1) return []
  const [layer] = layers
  const { type } = layer
  return [
    ...(type === 'text' ? [{ section: 'text', name: 'Text' }] : []),
    ...(layer.type === 'text' && !layer.captions ? [{ section: 'text-motion', name: 'Letters' }] : []),
    { section: 'transform', name: 'Basics' },
    ...(type === 'video' ? [{ section: 'speed', name: 'Speed' }] : []),
    { section: type === 'image' || type === 'video' || (layer.type === 'rectangle' && layer.adjustment) ? 'colour' : 'effects', name: 'Look' },
    ...(type === 'image' || type === 'video' ? [{ section: 'background', name: 'Cut out' }] : []),
    { section: 'transitions', name: 'Motion' },
  ]
}

/** Jumps to a part of the properties, and shows which part is on screen. */
export function SectionTabs({ layers }: { layers: readonly Layer[] }) {
  const tabs = tabsFor(layers)
  const ref = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const selectedId = layers.length === 1 ? layers[0].id : null
  const sections = tabs.map(({ section }) => section).join()

  useEffect(() => {
    const body = ref.current?.parentElement?.querySelector<HTMLElement>('[data-sections]')
    if (!body) return
    const update = () => {
      const top = body.getBoundingClientRect().top + 40
      const passed = sections.split(',').filter((id) => {
        const section = body.querySelector(`[data-section="${id}"]`)
        return section !== null && section.getBoundingClientRect().top <= top
      })
      setCurrent(passed.at(-1) ?? null)
    }
    update()
    body.addEventListener('scroll', update, { passive: true })
    return () => body.removeEventListener('scroll', update)
  }, [sections, selectedId])

  if (tabs.length === 0) return null
  return (
    <nav ref={ref} className={styles.tabs} aria-label="Parts of the properties">
      {tabs.map(({ section, name }, index) => (
        <button key={section} type="button" aria-current={(current ?? tabs[0].section) === section || undefined} onClick={() => showSection(section)} data-testid={`properties-tab-${index}`} data-tab={section}>
          {name}
        </button>
      ))}
    </nav>
  )
}
