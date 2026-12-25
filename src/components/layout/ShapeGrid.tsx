import { SHAPES } from '../../engine/shapes'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import styles from './ShapeGrid.module.css'

const TILE = 30

/** Every shape; a tap puts it in the middle of the picture. */
export function ShapeGrid({ onAdded }: { onAdded: () => void }) {
  return (
    <div className={styles.grid}>
      {SHAPES.map(({ id, label, ratio, path, create }) => {
        const width = ratio >= 1 ? TILE : TILE * ratio
        const height = Math.max(3, width / ratio)
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              const store = useProjectStore.getState()
              const layer = store.addPreparedLayer(create(store.project))
              useSelectionStore.getState().setSelection([layer.id])
              useEditorStore.getState().setTool('select')
              onAdded()
            }}
            data-testid={`shape-${id}`}
          >
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
              <path d={path(width, height)} />
            </svg>
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
