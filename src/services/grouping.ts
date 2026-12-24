import { expandToGroups } from '../engine/group-operations'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'

/** Selects a layer together with its group; `additive` toggles the whole group. */
export function selectWithGroup(id: string, additive = false): void {
  const { selectedIds, setSelection } = useSelectionStore.getState()
  const ids = expandToGroups(selectLayers(useProjectStore.getState()), [id])
  if (!additive) return setSelection(ids)
  const affected = new Set(ids)
  const others = selectedIds.filter((selected) => !affected.has(selected))
  setSelection(selectedIds.includes(id) ? others : [...others, ...ids])
}

export function groupSelection(): void {
  useProjectStore.getState().groupLayers(useSelectionStore.getState().selectedIds)
}

export function ungroupSelection(): void {
  useProjectStore.getState().ungroupLayers(useSelectionStore.getState().selectedIds)
}
