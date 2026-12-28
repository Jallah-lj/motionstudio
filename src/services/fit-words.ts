import { DEFAULT_LINE_HEIGHT } from '../engine/text-format'
import type { Layer, Project, TextLayer } from '../engine/types'
import { layoutOf } from '../render/rich-text'

/** Fonts that come with the app; the others are whatever the device has. */
async function loadFonts(project: Project): Promise<void> {
  const wanted = new Map<string, string>()
  for (const { layers } of project.scenes)
    for (const layer of layers) {
      if (layer.type !== 'text') continue
      for (const [font] of layer.fontFamily.matchAll(/[^,]+ Variable/g)) {
        const key = `${layer.fontStyle} 20px "${font.trim()}"`
        wanted.set(key, (wanted.get(key) ?? '') + layer.text)
      }
    }
  // Without them the text is still readable, so a failure stops nothing.
  await Promise.all([...wanted].map(([font, text]) => document.fonts?.load(font, text).catch(() => [])))
}

function overflows(layer: TextLayer): boolean {
  const { lines } = layoutOf(layer)
  const rows = Math.max(1, Math.round(layer.height / (layer.fontSize * (layer.lineHeight ?? DEFAULT_LINE_HEIGHT))))
  return lines.length > rows || lines.some(({ width }) => width > layer.width * 1.01)
}

/** The largest size at which the text keeps to the lines it was designed in. */
function fitted(layer: Layer): Layer {
  if (layer.type !== 'text' || layer.bend || layer.captions || !overflows(layer)) return layer
  for (let share = 0.96; share > 0.4; share -= 0.04) {
    const smaller = { ...layer, fontSize: Math.round(layer.fontSize * share), height: Math.round(layer.height * share) }
    if (overflows(smaller)) continue
    // It stays in the middle of the place it had, unless it moves up or down.
    return layer.animation.tracks.y ? smaller : { ...smaller, y: layer.y + (layer.height - smaller.height) / 2 }
  }
  return layer
}

/** Phones have other fonts than computers, often wider ones. Makes a template's words fit where they are meant to be. */
export async function fitWords(project: Project): Promise<Project> {
  await loadFonts(project)
  return { ...project, scenes: project.scenes.map((scene) => ({ ...scene, layers: scene.layers.map(fitted) })) }
}
