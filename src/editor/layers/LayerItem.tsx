import { memo, useState } from 'react'
import type { DragEvent, KeyboardEvent, MouseEvent } from 'react'
import { Icons } from '../../components/icons'
import { IconButton } from '../../components/ui/IconButton'
import type { Layer } from '../../engine/types'
import styles from './LayerPanel.module.css'

const TYPE_ICONS = {
  rectangle: <Icons.Rectangle />,
  circle: <Icons.Circle />,
  shape: <Icons.Shapes />,
  text: <Icons.Text />,
  image: <Icons.Image />,
  video: <Icons.Video />,
}

export interface LayerItemProps {
  layer: Layer
  selected: boolean
  isTop: boolean
  isBottom: boolean
  onSelect: (id: string, additive: boolean) => void
  onRename: (id: string, name: string) => void
  onToggleVisible: (layer: Layer) => void
  onToggleLocked: (layer: Layer) => void
  onMove: (id: string, move: 'forward' | 'backward') => void
  onDelete: (id: string) => void
  onDragStart: (id: string) => void
  onDropOn: (targetId: string) => void
}

function LayerItemComponent({
  layer,
  selected,
  isTop,
  isBottom,
  onSelect,
  onRename,
  onToggleVisible,
  onToggleLocked,
  onMove,
  onDelete,
  onDragStart,
  onDropOn,
}: LayerItemProps) {
  const [editing, setEditing] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [dragging, setDragging] = useState(false)

  const finishRename = (value: string) => {
    setEditing(false)
    if (value.trim() && value.trim() !== layer.name) onRename(layer.id, value)
  }

  const handleNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') finishRename(event.currentTarget.value)
    if (event.key === 'Escape') setEditing(false)
  }

  const stop = (event: MouseEvent) => event.stopPropagation()

  return (
    <li
      className={styles.item}
      data-selected={selected || undefined}
      data-grouped={layer.groupId !== null || undefined}
      data-hidden={!layer.visible || undefined}
      data-drag-over={dragOver || undefined}
      data-dragging={dragging || undefined}
      data-testid="layer-item"
      data-layer-id={layer.id}
      aria-selected={selected}
      role="option"
      draggable={!editing}
      onClick={(event) => onSelect(layer.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onDragStart={(event: DragEvent) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', layer.id)
        onDragStart(layer.id)
        setDragging(true)
      }}
      onDragEnd={() => setDragging(false)}
      onDragOver={(event) => {
        event.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragOver(false)
        onDropOn(layer.id)
      }}
    >
      <span className={styles.typeIcon} aria-hidden="true">
        {layer.type === 'rectangle' && layer.adjustment ? <Icons.Adjustment /> : TYPE_ICONS[layer.type]}
      </span>
      {editing ? (
        <input
          className={styles.nameInput}
          defaultValue={layer.name}
          autoFocus
          maxLength={120}
          aria-label="Layer name"
          data-testid="layer-name-input"
          onClick={stop}
          onFocus={(event) => event.target.select()}
          onBlur={(event) => finishRename(event.target.value)}
          onKeyDown={handleNameKeyDown}
        />
      ) : (
        <span
          className={styles.name}
          title={`${layer.name} — double-click to rename`}
          data-testid="layer-name"
          onDoubleClick={(event) => {
            event.stopPropagation()
            setEditing(true)
          }}
        >
          {layer.name}
        </span>
      )}
      {layer.groupId && (
        <span className={styles.groupBadge} title="In a group. Click here or double-click on the canvas to edit it alone." data-testid="layer-group-badge">
          <Icons.Group />
        </span>
      )}
      <span className={styles.actions} onClick={stop}>
        <IconButton size="sm" label="Move up" icon={<Icons.ChevronUp />} disabled={isTop} onClick={() => onMove(layer.id, 'forward')} className={styles.revealAction} />
        <IconButton size="sm" label="Move down" icon={<Icons.ChevronDown />} disabled={isBottom} onClick={() => onMove(layer.id, 'backward')} className={styles.revealAction} />
        <IconButton size="sm" label="Delete layer" icon={<Icons.Trash />} onClick={() => onDelete(layer.id)} className={`${styles.revealAction} ${styles.deleteAction}`} />
        <IconButton
          size="sm"
          label={layer.locked ? 'Unlock layer' : 'Lock layer'}
          icon={layer.locked ? <Icons.Lock /> : <Icons.Unlock />}
          active={layer.locked}
          className={layer.locked ? undefined : styles.hoverAction}
          onClick={() => onToggleLocked(layer)}
          data-testid="layer-lock-toggle"
        />
        <IconButton
          size="sm"
          label={layer.visible ? 'Hide layer' : 'Show layer'}
          icon={layer.visible ? <Icons.Eye /> : <Icons.EyeOff />}
          className={layer.visible ? styles.hoverAction : undefined}
          onClick={() => onToggleVisible(layer)}
          data-testid="layer-visibility-toggle"
        />
      </span>
    </li>
  )
}

export const LayerItem = memo(LayerItemComponent)
