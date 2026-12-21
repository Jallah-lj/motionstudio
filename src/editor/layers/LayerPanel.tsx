import { useCallback, useMemo, useRef } from 'react'
import type { Layer } from '../../engine/types'
import { selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { LayerItem } from './LayerItem'
import styles from './LayerPanel.module.css'

/** Layer manager: lists layers top-most first; supports select, rename, hide, lock, reorder and delete. */
export function LayerPanel() {
  const layers = useProjectStore(selectLayers)
  const updateLayer = useProjectStore((state) => state.updateLayer)
  const moveLayer = useProjectStore((state) => state.moveLayer)
  const moveLayerToIndex = useProjectStore((state) => state.moveLayerToIndex)
  const removeLayers = useProjectStore((state) => state.removeLayers)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const select = useSelectionStore((state) => state.select)
  const draggingId = useRef<string | null>(null)

  // Display order is the reverse of stacking order: the top-most layer is listed first.
  const ordered = useMemo(() => [...layers].sort((a, b) => b.zIndex - a.zIndex), [layers])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const topZ = layers.length - 1

  const handleSelect = useCallback((id: string, additive: boolean) => select(id, { additive }), [select])
  const handleRename = useCallback((id: string, name: string) => updateLayer(id, { name }), [updateLayer])
  const handleToggleVisible = useCallback((layer: Layer) => updateLayer(layer.id, { visible: !layer.visible }), [updateLayer])
  const handleToggleLocked = useCallback((layer: Layer) => updateLayer(layer.id, { locked: !layer.locked }), [updateLayer])
  const handleDelete = useCallback((id: string) => removeLayers([id]), [removeLayers])
  const handleDragStart = useCallback((id: string) => {
    draggingId.current = id
  }, [])
  const handleDropOn = useCallback(
    (targetId: string) => {
      const sourceId = draggingId.current
      draggingId.current = null
      if (!sourceId || sourceId === targetId) return
      const target = layers.find((layer) => layer.id === targetId)
      if (target) moveLayerToIndex(sourceId, target.zIndex)
    },
    [layers, moveLayerToIndex],
  )

  return (
    <section className={styles.panel} aria-label="Layers">
      <header className={styles.header}>
        <h2 className={styles.title}>Layers</h2>
        <span className={styles.count} data-testid="layer-count">
          {layers.length}
        </span>
      </header>
      {ordered.length === 0 ? (
        <p className={styles.empty}>No layers yet. Choose the Rectangle, Circle or Text tool and click the canvas.</p>
      ) : (
        <ul className={styles.list} role="listbox" aria-label="Layer list" aria-multiselectable="true" data-testid="layer-list">
          {ordered.map((layer) => (
            <LayerItem
              key={layer.id}
              layer={layer}
              selected={selectedSet.has(layer.id)}
              isTop={layer.zIndex === topZ}
              isBottom={layer.zIndex === 0}
              onSelect={handleSelect}
              onRename={handleRename}
              onToggleVisible={handleToggleVisible}
              onToggleLocked={handleToggleLocked}
              onMove={moveLayer}
              onDelete={handleDelete}
              onDragStart={handleDragStart}
              onDropOn={handleDropOn}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
