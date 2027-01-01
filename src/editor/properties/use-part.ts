import type { Layer } from '../../engine/types'
import { useSectionStore } from '../../stores/section-store'
import type { PropertyPart } from '../../stores/section-store'

/** The parts of the properties a layer has, the most used one first. */
function partsOf(layer: Layer, hasSound: boolean): PropertyPart[] {
  if (layer.type === 'rectangle' && layer.adjustment) return ['look', 'basic', 'motion']
  if (layer.type === 'text') return ['text', 'basic', 'look', 'motion']
  if (layer.type === 'image') return ['basic', 'look', 'retouch', 'cutout', 'motion']
  if (layer.type === 'video') return ['basic', 'speed', ...(hasSound ? (['audio'] as const) : []), 'look', 'retouch', 'cutout', 'motion']
  return ['basic', 'look', 'motion']
}

/** The part on screen. Each kind of layer remembers its own. */
export function usePart(layer: Layer, hasSound: boolean): { part: PropertyPart; parts: PropertyPart[] } {
  const chosen = useSectionStore((state) => state.parts[layer.type])
  const parts = partsOf(layer, hasSound)
  return { part: chosen && parts.includes(chosen) ? chosen : parts[0], parts }
}
