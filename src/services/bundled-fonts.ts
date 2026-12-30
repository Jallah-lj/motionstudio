import type { Project } from '../engine/types'

/** Fonts that come with the app, in the weights that templates use. The others are whatever the device has. */
const BUNDLED = ['Geist Variable', 'Bodoni Moda Variable', 'Geist Mono Variable', 'Caveat Variable', 'Cormorant Variable', 'Pinyon Script', 'Anton', 'Archivo Black'] as const
const isBundled = (font: string) => BUNDLED.some((name) => name === font)

const load = (font: string, text?: string) => document.fonts?.load(font, text).catch(() => [])

/**
 * Loads the bundled fonts a project uses. A canvas does not wait for fonts by itself: it would measure and
 * draw the words with another one. Without them the text is still readable, so a failure stops nothing.
 */
export async function loadFonts(project: Project): Promise<void> {
  const wanted = new Map<string, string>()
  for (const { layers } of project.scenes)
    for (const layer of layers) {
      if (layer.type !== 'text') continue
      // Only the first one the device can show matters, but which one that is differs.
      for (const font of layer.fontFamily.split(',').map((name) => name.trim().replace(/['"]/g, '')).filter(isBundled)) {
        const key = `${layer.fontStyle} 20px "${font}"`
        wanted.set(key, (wanted.get(key) ?? '') + layer.text)
      }
    }
  await Promise.all([...wanted].map(([font, text]) => load(font, text)))
}

/** Fetches all of them while nothing else is going on, so a font chosen later shows at once. */
export function warmFonts(): void {
  const start = () => void Promise.all(BUNDLED.flatMap((font) => [load(`20px "${font}"`), load(`bold 20px "${font}"`)]))
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 4000 })
  else setTimeout(start, 1500)
}
