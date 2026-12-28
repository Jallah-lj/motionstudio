import { useRef } from 'react'
import { LayerPanel } from '../../editor/layers/LayerPanel'
import { PropertiesPanel } from '../../editor/properties/PropertiesPanel'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { useEditorStore } from '../../stores/editor-store'
import { usePanelStore } from '../../stores/panel-store'
import { PanelResizer } from '../ui/PanelResizer'
import styles from './RightPropertiesPanel.module.css'

/** Right sidebar: properties of the selection on top, layer manager below. */
export function RightPropertiesPanel() {
  const open = useEditorStore((state) => state.rightPanelOpen)
  const toggle = useEditorStore((state) => state.toggleRightPanel)
  const divided = usePanelStore((state) => state.sizes.propertiesShare !== undefined)
  const layersOpen = usePanelStore((state) => state.layersOpen)
  const sheetRef = useRef<HTMLElement>(null)
  // From 900px down the panel lies over the canvas and is opened and closed with a button.
  useSheetFocus(sheetRef, open && window.innerWidth <= 900, { opener: '[data-opens="adjust"]' })
  return (
    <aside
      ref={sheetRef}
      tabIndex={-1}
      onKeyDown={(event) => {
        // In a field, Escape takes back what was typed.
        if (event.key !== 'Escape' || !open || window.innerWidth > 900 || (event.target as HTMLElement).matches('input, textarea, select')) return
        event.stopPropagation()
        toggle()
      }}
      className={styles.sidebar} data-layers-folded={!layersOpen || undefined} data-open={open || undefined} data-divided={divided || undefined} aria-label="Inspector">
      <header className={styles.sheetHeader}>
        <strong>Adjust</strong>
        <button type="button" onClick={toggle} data-testid="adjust-done">
          Done
        </button>
      </header>
      <div className={styles.properties}>
        <PropertiesPanel />
        <PanelResizer size="propertiesShare" edge="bottom" label="Resize the properties and layers" />
      </div>
      <div className={styles.layers}>
        <LayerPanel />
      </div>
      <PanelResizer size="inspectorWidth" edge="left" label="Resize the properties panel" />
    </aside>
  )
}
