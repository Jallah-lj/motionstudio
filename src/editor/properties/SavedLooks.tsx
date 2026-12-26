import { useEffect, useState } from 'react'
import { Icons } from '../../components/icons'
import { LookSwatch } from '../../components/ui/LookGrid'
import looks from '../../components/ui/LookGrid.module.css'
import type { PictureAdjust } from '../../engine/types'
import { useCanvasStore } from '../../stores/canvas-store'
import { MAX_PRESET_NAME, useColourPresetStore } from '../../stores/colour-preset-store'
import { useEditorStore } from '../../stores/editor-store'
import styles from './ColourGrade.module.css'
import panel from './PropertiesPanel.module.css'

/** Shows the picture without its colours for as long as it is pressed. */
export function CompareButton({ layerId, disabled }: { layerId: string; disabled: boolean }) {
  const held = useCanvasStore((state) => state.uncoloured === layerId)
  const show = (on: boolean) => useCanvasStore.getState().setUncoloured(on ? layerId : null)
  // Another selection or closed panel must not leave it stuck.
  useEffect(() => () => useCanvasStore.getState().setUncoloured(null), [layerId])
  return (
    <button
      type="button"
      className={`${panel.actionButton} ${styles.compare}`}
      disabled={disabled}
      data-held={held || undefined}
      aria-pressed={held}
      title="Hold to see the picture without these changes"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        show(true)
      }}
      onLostPointerCapture={() => show(false)}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        event.preventDefault()
        event.stopPropagation()
        show(true)
      }}
      onKeyUp={() => show(false)}
      onBlur={() => show(false)}
      data-testid="colour-compare"
    >
      <Icons.Eye /> {held ? 'Before' : 'Hold to compare'}
    </button>
  )
}

/** Looks the user kept, and the way to keep the current one. */
export function SavedLooks({ sample, value, onChoose }: { sample: HTMLCanvasElement | null; value: PictureAdjust | null; onChoose: (adjust: PictureAdjust) => void }) {
  const { presets, add, remove } = useColourPresetStore()
  const [name, setName] = useState<string | null>(null)
  const current = JSON.stringify(value)
  const save = () => {
    if (name === null || !value) return
    const { notify } = useEditorStore.getState()
    if (add(name, value)) {
      setName(null)
      notify('success', 'Saved. You’ll find it under My looks in every project on this device.')
    } else notify('error', 'There is no room for another look. Delete one you no longer use first.')
  }
  return (
    <div className={styles.saved}>
      <h4 className={panel.groupTitle}>My looks</h4>
      {presets.length > 0 && (
        <div className={looks.looks} role="group" aria-label="My looks">
          {presets.map((preset) => (
            <div key={preset.id} className={styles.own}>
              <button type="button" title={preset.name} aria-pressed={JSON.stringify(preset.adjust) === current} onClick={() => onChoose(preset.adjust)} data-testid="saved-look">
                <span>{sample && <LookSwatch sample={sample} adjust={preset.adjust} />}</span>
                {preset.name}
              </button>
              <button type="button" className={styles.delete} aria-label={`Delete the look ${preset.name}`} onClick={() => remove(preset.id)} data-testid="saved-look-delete">
                <Icons.Close />
              </button>
            </div>
          ))}
        </div>
      )}
      {name === null || !value ? (
        <button type="button" className={panel.actionButton} style={{ width: '100%' }} disabled={!value} onClick={() => setName('')} data-testid="look-save">
          <Icons.Plus /> Save these colours as a look
        </button>
      ) : (
        <form
          className={styles.naming}
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <input className={panel.select} autoFocus value={name} maxLength={MAX_PRESET_NAME} placeholder="Name of the look" aria-label="Name of the look" onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === 'Escape' && setName(null)} data-testid="look-name" />
          <button type="submit" className={panel.actionButton} data-testid="look-save-confirm">Save</button>
          <button type="button" className={panel.actionButton} onClick={() => setName(null)}>Cancel</button>
        </form>
      )}
    </div>
  )
}
