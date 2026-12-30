import { useState } from 'react'
import { Icons } from '../../components/icons'
import { IconButton } from '../../components/ui/IconButton'
import type { LayerFold } from '../../engine/layer-rows'
import styles from './LayerPanel.module.css'

interface LayerFoldItemProps {
  fold: LayerFold
  open: boolean
  selected: boolean
  onToggleOpen: () => void
  onSelect: () => void
  onToggleVisible: (visible: boolean) => void
  onToggleLocked: (locked: boolean) => void
  onDelete: () => void
  onDrop: () => void
}

/** A large group, such as the snow, as one row. */
export function LayerFoldItem({ fold, open, selected, onToggleOpen, onSelect, onToggleVisible, onToggleLocked, onDelete, onDrop }: LayerFoldItemProps) {
  const [dragOver, setDragOver] = useState(false)
  const visible = fold.layers.some((layer) => layer.visible)
  const locked = fold.layers.every((layer) => layer.locked)
  return (
    <li
      className={styles.item}
      data-selected={selected || undefined}
      data-hidden={!visible || undefined}
      data-drag-over={dragOver || undefined}
      data-testid="layer-fold"
      aria-selected={selected}
      role="option"
      onClick={onSelect}
      onDragOver={(event) => {
        event.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragOver(false)
        onDrop()
      }}
    >
      <span className={styles.foldToggle} onClick={(event) => event.stopPropagation()}>
        <IconButton size="sm" label={open ? `Close ${fold.name}` : `Show all of ${fold.name}`} icon={open ? <Icons.ChevronDown /> : <Icons.ChevronRight />} aria-expanded={open} onClick={onToggleOpen} data-testid="layer-fold-toggle" />
      </span>
      <span className={styles.name}>
        {fold.name} ({fold.layers.length})
      </span>
      <span className={styles.actions} onClick={(event) => event.stopPropagation()}>
        <IconButton size="sm" label={`Delete ${fold.name}`} icon={<Icons.Trash />} onClick={onDelete} className={styles.deleteAction} data-testid="layer-fold-delete" />
        <IconButton size="sm" label={locked ? 'Unlock group' : 'Lock group'} icon={locked ? <Icons.Lock /> : <Icons.Unlock />} active={locked} onClick={() => onToggleLocked(!locked)} />
        <IconButton size="sm" label={visible ? 'Hide group' : 'Show group'} icon={visible ? <Icons.Eye /> : <Icons.EyeOff />} onClick={() => onToggleVisible(!visible)} data-testid="layer-fold-visibility" />
      </span>
    </li>
  )
}
