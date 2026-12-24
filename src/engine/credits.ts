import type { AudioCredit, Project } from './types'

/** Credits for the sounds a project actually uses, each once. */
export function musicCredits(project: Project): AudioCredit[] {
  const used = new Set(project.scenes.flatMap((scene) => scene.audio.map((clip) => clip.assetId)))
  const found = new Map<string, AudioCredit>()
  for (const asset of project.audioAssets) {
    if (asset.credit && used.has(asset.id)) found.set(`${asset.credit.sourceUrl}\n${asset.credit.title}`, asset.credit)
  }
  return [...found.values()]
}

/** The line Creative Commons asks for: title, author, source and licence. */
export function creditLine(credit: AudioCredit): string {
  return `“${credit.title}” by ${credit.artist} (${credit.sourceUrl}), ${credit.license}: ${credit.licenseUrl}`
}
