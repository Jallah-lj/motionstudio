import coastUrl from '../../assets/samples/coast.webp'
import ridgeUrl from '../../assets/samples/ridge.webp'
import roadUrl from '../../assets/samples/road.webp'
import { animate } from '../../engine/edit-parts'
import { LOOKS } from '../../engine/layer-looks'
import { createLayerTransition, setLayerTransition } from '../../engine/layer-transitions'
import { createMask } from '../../engine/masks'
import { createImageLayer } from '../../engine/project-factory'
import { assemble, build } from '../../engine/template-parts'
import { createTextMotion } from '../../engine/text-format'
import type { ImageAsset } from '../../engine/types'

function still(name: string, dataUrl: string): ImageAsset {
  return { id: 'namibia-' + name.toLowerCase().replaceAll(' ', '-'), name, dataUrl, width: 944, height: 531, mimeType: 'image/webp' }
}

const ridge = still('Ridgeline', ridgeUrl)
const coast = still('Atlantic', coastUrl)
const road = still('Dust trail', roadUrl)
const size = { width: 1280, height: 720 }
const durationFrames = 450

function shot(asset: ImageAsset, inFrame: number, outFrame: number) {
  return { ...createImageLayer(asset, { ...size, name: asset.name, x: 0, y: 0 }), inFrame, outFrame }
}

/** The preview and the editable copy share all frames, including the two sides of the colour wipe. */
export function createFeatureFilm() {
  const opening = animate(shot(ridge, 0, 158), { scale: [[0, 1], [158, 1.14]] })
  const beach = animate(shot(coast, 158, 224), {
    scale: [[158, 1.23], [224, 1.08]],
    x: [[158, 116, 'easeOut'], [224, -40]],
  })
  // Both sides of the wipe must follow the same camera move, even though they start at different frames.
  function drive(from: number, lookId: 'noir' | 'gold') {
    const look = LOOKS.find(look => look.id === lookId)!
    const end = durationFrames - 1
    const scale = 1 + 0.12 * (from - 224) / (end - 224)
    return animate({ ...shot(road, from, durationFrames), name: look.label, adjust: look.adjust }, { scale: [[from, scale], [end, 1.12]] })
  }
  const noir = drive(224, 'noir')
  const gold = animate({
    ...drive(300, 'gold'),
    mask: { ...createMask('rectangle', size), width: 1, height: 1.1 },
  }, {
    maskX: [[310, -0.5, 'easeInOut'], [394, 0.5]],
  })
  const loop = { ...shot(ridge, 424, durationFrames), enter: createLayerTransition('fade', 'enter', { ...size, fps: 30 }) }
  const title = build('text', 'Film title', {
    x: 80, y: 235, width: 1120, height: 225, text: 'Namibia', fontSize: 174, align: 'center',
    fontFamily: 'Bodoni Moda Variable, Georgia, serif', fill: '#fff8eb', outFrame: 148,
    motion: { ...createTextMotion('rise', 30), frames: 29, stagger: 3, leave: true },
    animate: { scale: [[0, 0.93, 'linear'], [147, 1.06]] },
  })
  const subtitle = build('text', 'Opening credit', {
    x: 80, y: 469, width: 1120, height: 48, text: 'A TRAVEL FILM', fontSize: 26, letterSpacing: 11,
    fontFamily: 'Geist Variable, sans-serif', align: 'center', fill: '#fff6dd', outFrame: 136,
    animate: { opacity: [[0, 0], [24, 0], [55, 1], [108, 1], [135, 0]], y: [[24, 492], [55, 469]] },
  })

  const film = assemble('Namibia', durationFrames, '#161109', [opening, beach, noir, gold, loop, title, subtitle], size)
  film.assets = [ridge, coast, road]
  const stage = { ...size, durationFrames, fps: film.fps }
  const [scene] = film.scenes
  for (const [layer, kind] of [[beach, 'whip'], [noir, 'leak']] as const) {
    scene.layers = setLayerTransition(scene.layers, layer.id, 'enter', createLayerTransition(kind, 'enter', stage, true), stage)
  }
  return film
}
