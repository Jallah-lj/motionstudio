import { useCallback, useMemo, useRef, useState } from 'react'
import { foldLayers } from '../../engine/layer-rows'
import type { LayerFold, LayerRow } from '../../engine/layer-rows'
import type { Layer } from '../../engine/types'
import { Icons } from '../../components/icons'
import { usePanelStore } from '../../stores/panel-store'
import { selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { LayerFoldItem } from './LayerFoldItem'
import { LayerItem } from './LayerItem'
import styles from './LayerPanel.module.css'

/** Layer manager: lists layers top-most first; supports select, rename, hide, lock, reorder and delete. */
export function LayerPanel() {
  const layers = useProjectStore(selectLayers)
  const updateLayer = useProjectStore((state) => state.updateLayer)
  const updateLayers = useProjectStore((state) => state.updateLayers)
  const moveLayerToIndex = useProjectStore((state) => state.moveLayerToIndex)
  const removeLayers = useProjectStore((state) => state.removeLayers)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const select = useSelectionStore((state) => state.select)
  const setSelection = useSelectionStore((state) => state.setSelection)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const shown = usePanelStore((state) => state.layersOpen)
  const setShown = usePanelStore((state) => state.setLayersOpen)
  const draggingId = useRef<string | null>(null)

  // Display order is the reverse of stacking order: the top-most layer is listed first.
  const ordered = useMemo(() => [...layers].sort((a, b) => b.zIndex - a.zIndex), [layers])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const topZ = layers.length - 1
  const rows = useMemo(
    () => foldLayers(ordered).flatMap((row): LayerRow[] => ('fold' in row && open.has(row.fold.id) ? [row, ...row.fold.layers.map((layer) => ({ layer }))] : [row])),
    [ordered, open],
  )

  const handleSelect = useCallback((id: string, additive: boolean) => select(id, { additive }), [select])
  const handleRename = useCallback((id: string, name: string) => updateLayer(id, { name }), [updateLayer])
  const handleToggleVisible = useCallback((layer: Layer) => updateLayer(layer.id, { visible: !layer.visible }), [updateLayer])
  const handleToggleLocked = useCallback((layer: Layer) => updateLayer(layer.id, { locked: !layer.locked }), [updateLayer])
  const handleDelete = useCallback((id: string) => removeLayers([id]), [removeLayers])
  /** One row up or down; a folded group is a single row, so it is passed in one step. */
  const handleMove = useCallback(
    (id: string, move: 'forward' | 'backward') => {
      const list = rows.filter((row) => 'layer' in row || !open.has(row.fold.id))
      const index = list.findIndex((row) => 'layer' in row && row.layer.id === id)
      const next = list[index + (move === 'forward' ? -1 : 1)]
      if (index < 0 || !next) return
      const target = 'layer' in next ? next.layer : next.fold.layers.at(move === 'forward' ? 0 : -1)
      if (target) moveLayerToIndex(id, target.zIndex)
    },
    [rows, open, moveLayerToIndex],
  )
  const patchFold = (fold: LayerFold, patch: { visible: boolean } | { locked: boolean }) => updateLayers(new Map(fold.layers.map(({ id }) => [id, patch])))
  const toggleFold = (id: string) =>
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const handleDragStart = useCallback((id: string) => {
    draggingId.current = id
  }, [])
  const handleDropOn = useCallback(
    (targetId: string, belowId = targetId) => {
      const sourceId = draggingId.current
      draggingId.current = null
      if (!sourceId || sourceId === targetId) return
      const zOf = (id: string) => layers.find((layer) => layer.id === id)?.zIndex ?? 0
      moveLayerToIndex(sourceId, zOf(sourceId) > zOf(targetId) ? zOf(belowId) : zOf(targetId))
    },
    [layers, moveLayerToIndex],
  )

  // Folded, the bar still says what is selected.
  const chosen = shown ? undefined : selectedIds.length > 1 ? `${selectedIds.length} selected` : layers.find(({ id }) => id === selectedIds[0])?.name

  return (
    <section className={styles.panel} aria-label="Layers">
      <h2 className={styles.header} data-folded={!shown || undefined}>
        <button type="button" aria-expanded={shown} onClick={() => setShown(!shown)} title={shown ? 'Fold the list of layers away' : 'Show the list of layers'} data-testid="layers-toggle">
          <span className={styles.title}>Layers</span>
          <span className={styles.count} data-testid="layer-count">
            {layers.length}
          </span>
          <span className={styles.chosen}>{chosen}</span>
          <Icons.ChevronDown />
        </button>
      </h2>
      {!shown ? null : ordered.length === 0 ? (
        <p className={styles.empty}>Nothing here yet. Add a photo, words or a shape, and it shows up in this list.</p>
      ) : (
        <ul className={styles.list} role="listbox" aria-label="Layer list" aria-multiselectable="true" data-testid="layer-list">
          {rows.map((row) => 'fold' in row ? (
            <LayerFoldItem
              key={row.fold.id}
              fold={row.fold}
              open={open.has(row.fold.id)}
              selected={row.fold.layers.every(({ id }) => selectedSet.has(id))}
              onToggleOpen={() => toggleFold(row.fold.id)}
              onSelect={() => setSelection(row.fold.layers.map(({ id }) => id))}
              onToggleVisible={(visible) => patchFold(row.fold, { visible })}
              onToggleLocked={(locked) => patchFold(row.fold, { locked })}
              onDelete={() => removeLayers(row.fold.layers.map(({ id }) => id))}
              onDrop={() => handleDropOn(row.fold.layers[0].id, row.fold.layers[row.fold.layers.length - 1].id)}
            />
          ) : ((layer) => (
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
              onMove={handleMove}
              onDelete={handleDelete}
              onDragStart={handleDragStart}
              onDropOn={handleDropOn}
            />
          ))(row.layer))}
        </ul>
      )}
    </section>
  )
}
