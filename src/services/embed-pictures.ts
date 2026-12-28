import type { ImageAsset, Project } from '../engine/types'

async function embedded(asset: ImageAsset): Promise<ImageAsset> {
  if (asset.dataUrl.startsWith('data:')) return asset
  const response = await fetch(asset.dataUrl)
  if (!response.ok) throw new Error('A picture of this template could not be loaded. Check the connection and try again.')
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ ...asset, dataUrl: String(reader.result).replace(/^data:[^;,]*/, `data:${asset.mimeType}`) })
    reader.onerror = () => reject(new Error('A picture of this template could not be read.'))
    reader.readAsDataURL(blob)
  })
}

/** Puts pictures that come with the app into the project itself, so that it still opens elsewhere and years from now. */
export async function embedPictures(project: Project): Promise<Project> {
  if (project.assets.every(({ dataUrl }) => dataUrl.startsWith('data:'))) return project
  return { ...project, assets: await Promise.all(project.assets.map(embedded)) }
}
