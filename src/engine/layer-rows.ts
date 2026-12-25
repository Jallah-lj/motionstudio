import type { Layer } from './types'

/** Groups this large take one row in lists until they are opened: nobody wants 38 rows of snow. */
export const FOLD_FROM = 5

export interface LayerFold {
  id: string
  name: string
  layers: Layer[]
}
export type LayerRow = { layer: Layer } | { fold: LayerFold }

/** The name its layers share, apart from a number at the end ("Blinds 1", "Blinds 2"). */
function foldName(layers: readonly Layer[]): string {
  const names = new Set(layers.map(({ name }) => name.replace(/ \d+$/, '')))
  return names.size === 1 ? [...names][0] : 'Group'
}

/** Rows for layers in display order. Only members that lie next to each other are put together, so the order stays true. */
export function foldLayers(layers: readonly Layer[]): LayerRow[] {
  const rows: LayerRow[] = []
  for (let start = 0; start < layers.length; ) {
    const { groupId } = layers[start]
    let end = start + 1
    while (groupId && end < layers.length && layers[end].groupId === groupId) end += 1
    const run = layers.slice(start, end)
    if (run.length >= FOLD_FROM) rows.push({ fold: { id: `fold:${run[0].id}`, name: foldName(run), layers: run } })
    else rows.push(...run.map((layer) => ({ layer })))
    start = end
  }
  return rows
}
