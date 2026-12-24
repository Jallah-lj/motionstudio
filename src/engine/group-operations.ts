import { createId } from '../utils/id'
import type { Layer } from './types'

/** Groups are flat: layers sharing a `groupId` are selected and moved together. */

/** Adds every other member of the groups touched by `ids`, keeping the given order first. */
export function expandToGroups(layers: readonly Layer[], ids: readonly string[]): string[] {
  const requested = new Set(ids)
  const groups = new Set(layers.filter((layer) => layer.groupId && requested.has(layer.id)).map((layer) => layer.groupId))
  if (groups.size === 0) return [...ids]
  const members = layers.filter((layer) => layer.groupId && groups.has(layer.groupId) && !requested.has(layer.id))
  // Requested ids stay last because the last id is the primary selection.
  return [...members.map((layer) => layer.id), ...ids]
}

export function groupLayers(layers: readonly Layer[], ids: readonly string[]): Layer[] {
  const members = new Set(ids)
  if (layers.filter((layer) => members.has(layer.id)).length < 2) return layers as Layer[]
  const groupId = createId()
  return dissolveSingletons(layers.map((layer) => (members.has(layer.id) ? { ...layer, groupId } : layer)))
}

export function ungroupLayers(layers: readonly Layer[], ids: readonly string[]): Layer[] {
  const members = new Set(ids)
  const groups = new Set(layers.filter((layer) => layer.groupId && members.has(layer.id)).map((layer) => layer.groupId))
  if (groups.size === 0) return layers as Layer[]
  return layers.map((layer) => (layer.groupId && groups.has(layer.groupId) ? { ...layer, groupId: null } : layer))
}

/** A group of one is meaningless (e.g. after deleting its siblings), so it is dissolved. */
export function dissolveSingletons(layers: Layer[]): Layer[] {
  const counts = new Map<string, number>()
  for (const layer of layers) if (layer.groupId) counts.set(layer.groupId, (counts.get(layer.groupId) ?? 0) + 1)
  if (![...counts.values()].includes(1)) return layers
  return layers.map((layer) => (layer.groupId && counts.get(layer.groupId) === 1 ? { ...layer, groupId: null } : layer))
}
