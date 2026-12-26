import type { Project } from './types'

/** Retain sources referenced by clips or explicitly pinned to the project. */
export function pruneAssets(project: Project): Project {
  const used = new Set(project.mediaIds)
  for (const scene of project.scenes) for (const layer of scene.layers) {
    if (!('assetId' in layer)) continue
    used.add(layer.assetId)
    if (layer.original) used.add(layer.original.assetId)
  }
  for (const scene of project.scenes) for (const clip of scene.audio) used.add(clip.assetId)
  const assets = project.assets.filter((asset) => used.has(asset.id))
  const audioAssets = project.audioAssets.filter((asset) => used.has(asset.id))
  const videoAssets = project.videoAssets.filter((asset) => used.has(asset.id))
  if (assets.length === project.assets.length && videoAssets.length === project.videoAssets.length && audioAssets.length === project.audioAssets.length) return project
  return { ...project, assets, audioAssets, videoAssets }
}

/** View-only links must not expose the contents of the private media bin. */
export function mediaForShare(project: Project): Project {
  return pruneAssets({ ...project, mediaIds: undefined })
}
