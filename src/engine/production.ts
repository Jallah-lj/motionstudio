import { createId } from '../utils/id'
import { withCinemaFrame } from './cinema-frame'
import { creditRoll, isCredits, rollSeconds } from './credit-roll'
import { animate } from './edit-parts'
import { createEffect } from './pro-effects'
import { setLayerTransition, createLayerTransition } from './layer-transitions'
import { LOOKS } from './layer-looks'
import { isPhotoSlot, isSlotAsset } from './picture-frames'
import { PHOTO_SLOT } from './photo-slot'
import { CLEAN, DIDONE, HEAVY, letters, slot, solid, TALL, words } from './pro/parts'
import { createAdjustmentLayer, createProject } from './project-factory'
import { PRODUCTION_KINDS, SHOT_SIZES } from './production-kinds'
import type { ProductionKind, ShotSize } from './production-kinds'
import { LAYER_SETS, placeSet } from './title-sets'
import type { Chapter, Layer, PlannedShot, Project, Scene, TextLayer } from './types'
import { LIMITS } from './types'

/** A whole film laid out from its plan: parts, shots, titles, colour, frame and credits, every piece an ordinary layer. */

export interface ProductionOptions {
  kind: string
  title: string
  by: string
  /** Multiplies the length of every shot. */
  length: number
  fps: number
  width: number
  height: number
  frame: number | null
}

const SCRIPT = 'Pinyon Script, Snell Roundhand, cursive'
const SERIF = 'Cormorant Variable, Garamond, Georgia, serif'

export const productionKind = (id: string): ProductionKind => PRODUCTION_KINDS.find((kind) => kind.id === id) ?? PRODUCTION_KINDS[0]
export const productionSeconds = ({ parts }: ProductionKind, length = 1): number => parts.reduce((total, { shots }) => total + shots.reduce((sum, [, , seconds]) => sum + seconds * length, 0), 0)

/** Fits on one line of `width`, as far as that can be told without measuring. */
const fitted = (text: string, size: number, width: number, wide: number) => Math.round(Math.min(size, width / Math.max(1, text.length * wide)))

function openingTitle(kind: ProductionKind, text: string, by: string, { width, height, fps }: Pick<Project, 'width' | 'height' | 'fps'>, from: number, to: number): Layer[] {
  const faces = {
    serif: { fontFamily: SERIF, wide: 0.72, spec: { textCase: 'upper', letterSpacing: 14, fill: '#fff6e2', ...letters('fade', 'letter', 20, 2) } },
    didone: { fontFamily: DIDONE, wide: 0.56, spec: { fill: '#ffffff', ...letters('rise', 'letter', 18, 1) } },
    tall: { fontFamily: TALL, wide: 0.5, spec: { textCase: 'upper', fill: '#ffffff', ...letters('stamp', 'word', 10, 6) } },
    heavy: { fontFamily: HEAVY, wide: 0.72, spec: { fill: '#ffffff', ...letters('pop', 'word', 12, 5) } },
    clean: { fontFamily: CLEAN, wide: 0.58, spec: { fontStyle: 'bold', fill: '#ffffff', letterSpacing: -2, ...letters('rise', 'word', 16, 4) } },
    script: { fontFamily: SCRIPT, wide: 0.44, spec: { fill: '#fff4dc', ...letters('fade', 'letter', 20, 1) } },
    gold: { fontFamily: DIDONE, wide: 0.66, spec: { textCase: 'upper', fontStyle: 'bold', fill: '#ffffff', letterSpacing: 6, ...solid('gold', Math.min(width, height) * 0.06, Math.min(width, height) * 0.006) } },
  } as const
  const { fontFamily, wide, spec } = faces[kind.title]
  const box = width * 0.86
  const size = fitted(text, Math.min(width, height) * (kind.title === 'script' ? 0.2 : 0.16), box, wide)
  const at = { inFrame: from, outFrame: to }
  const middle = height / 2
  const shadow = kind.title === 'gold' ? {} : { shadow: { color: '#000000', blur: size * 0.3, offsetX: 0, offsetY: size * 0.04 } }
  const title = animate(words('Title', (width - box) / 2, middle - size * 0.65, box, size, text, { ...spec, ...shadow, ...at, fontFamily, align: 'center' } as object), { opacity: [[from, 0, 'easeOut'], [from + 12, 1, 'linear'], [to - 14, 1, 'easeIn'], [to - 1, 0]], scale: [[from, 1, 'linear'], [to - 1, 1.05]] })
  if (!by) return [title]
  const small = Math.round(Math.min(width, height) * 0.03)
  return [title, animate(words('By', (width - box) / 2, middle + size * 0.75, box, small, by, { ...at, fontFamily: CLEAN, align: 'center', fill: '#efe6d2', letterSpacing: 6, shadow: { color: '#000000', blur: 12, offsetX: 0, offsetY: 2 } }), { opacity: [[from, 0], [from + Math.round(fps * 0.8), 0, 'easeOut'], [from + Math.round(fps * 1.4), 1, 'linear'], [to - 14, 1, 'easeIn'], [to - 1, 0]] })]
}

/** Slow moves that suit how near the camera is. */
export function camera(layer: Layer, size: ShotSize, index: number, width: number, from: number, to: number): Layer {
  const reach = width * 0.03 * (index % 2 ? 1 : -1)
  if (size === 'aerial') return animate(layer, { scale: [[from, 1.14, 'linear'], [to, 1.02]] })
  if (size === 'move') return animate(layer, { scale: [[from, 1.1], [to, 1.1]], x: [[from, -reach, 'linear'], [to, reach]] })
  if (size === 'talk') return animate(layer, { scale: [[from, 1.0, 'linear'], [to, 1.03]] })
  return animate(layer, { scale: [[from, index % 2 ? 1.08 : 1.01, 'linear'], [to, index % 2 ? 1.01 : 1.08]] })
}

export const defaultCredits = (title: string, by: string, music?: string): string =>
  [title, '', ...(by ? [`A film by: ${by}`] : []), 'Director: Name', 'Producer: Name', 'Camera: Name', 'Sound: Name', 'Editor: Name', ...(music ? [`Music: ${music}`] : []), '', 'With', 'Name', 'Name', '', 'Thank you'].join('\n')

export function buildProduction(options: ProductionOptions): Project {
  const kind = productionKind(options.kind)
  const { width, height, fps, length } = options
  const title = options.title.trim() || kind.name
  const by = options.by.trim()
  const canvas = { width, height, fps }
  const chapters: Chapter[] = []
  const shots: PlannedShot[] = []
  let pictures: Layer[] = []
  const above: Layer[] = []
  const joins: string[] = []
  let at = 0
  let index = 0
  let speaker = 0
  kind.parts.forEach((part, partIndex) => {
    chapters.push({ id: createId(), name: part.name, frame: at, aim: part.aim })
    const begins = at
    part.shots.forEach(([size, what, seconds], shotIndex) => {
      const to = at + Math.max(2, Math.round(seconds * length * fps))
      const place = { ...slot(`${SHOT_SIZES[size].name}: ${what}`.slice(0, LIMITS.nameLength), 0, 0, width, height), inFrame: at, outFrame: to }
      const layer = camera(place, size, index, width, at, to)
      pictures.push({ ...layer, zIndex: -index })
      shots.push({ layerId: layer.id, size, what })
      // Parts melt into each other; inside a part it depends on the film.
      if (index > 0 && (kind.cut === 'crossfade' || (shotIndex === 0 && partIndex > 0))) joins.push(layer.id)
      if (size === 'talk') {
        speaker += 1
        const set = LAYER_SETS.find(({ id }) => id === kind.names)!
        const names = placeSet({ ...set, make: () => set.make().map((one) => (one.type === 'text' ? named(one, speaker) : one)) }, { ...canvas, durationFrames: LIMITS.maxDurationFrames, frame: at + Math.round(fps * 0.6) })
        above.push(...names.map((one) => ({ ...one, outFrame: Math.min(one.outFrame ?? to, to - 2) })).filter((one) => (one.outFrame ?? 0) > one.inFrame))
      }
      at = to
      index += 1
    })
    if (part.card) {
      const size = Math.round(Math.min(width, height) * 0.062)
      const until = Math.min(at, begins + Math.round(fps * 3))
      above.push(animate(words(`Part: ${part.name}`, width * 0.07, height * 0.14, width * 0.8, size, part.name, { fontFamily: DIDONE, fill: '#ffffff', inFrame: begins, outFrame: until, shadow: { color: '#000000', blur: size * 0.4, offsetX: 0, offsetY: 2 }, ...letters('rise', 'word', 16, 4) }), { opacity: [[begins, 1, 'linear'], [until - 10, 1, 'easeIn'], [until - 1, 0]] }))
    }
  })
  const picturesEnd = at
  // The trailer's title comes after the rush; others open with it.
  const titleSeconds = Math.min(4, Math.max(2, kind.parts[0].shots.slice(0, 2).reduce((sum, [, , seconds]) => sum + seconds * length, 0)))
  const titleAt = kind.id === 'trailer' ? chapters[chapters.length - 1].frame - Math.round(titleSeconds * fps) : Math.round(fps * 0.4)
  above.push(...openingTitle(kind, title, by, canvas, Math.max(0, titleAt), Math.max(0, titleAt) + Math.round(titleSeconds * fps)))

  const credits = defaultCredits(title, by)
  const end = picturesEnd + Math.round(rollSeconds(credits.split('\n').length) * fps)
  chapters.push({ id: createId(), name: 'Credits', frame: picturesEnd, aim: 'Thank everybody who helped.' })
  const project = createProject({ name: title, width, height, fps, durationFrames: end, background: '#000000' })
  const stage = { ...canvas, durationFrames: end }
  for (const id of joins) pictures = setLayerTransition(pictures, id, 'enter', { ...createLayerTransition('crossfade', 'enter', stage, true), frames: Math.round(fps * 0.7) }, stage)

  const grade: Layer = {
    ...createAdjustmentLayer(canvas),
    name: 'Colour of the film',
    adjust: LOOKS.find(({ id }) => id === kind.look)?.adjust ?? null,
    ...(kind.grain ? { effects: [{ ...createEffect('halation'), strength: 26 }, { ...createEffect('film16'), strength: 16 }] } : {}),
    outFrame: picturesEnd,
  }
  // The timeline lists the top layer first, so the first shot lies highest: the film reads from top to bottom.
  const ordered = withCinemaFrame([...creditRoll(credits, canvas, picturesEnd, end), ...pictures.sort((a, b) => a.zIndex - b.zIndex), grade, ...above], canvas, options.frame)
  return { ...project, assets: [PHOTO_SLOT], scenes: [{ ...project.scenes[0], layers: ordered, plan: { chapters, shots } }] }
}

function named(layer: TextLayer, speaker: number): TextLayer {
  const main = /^(Name|Place|Handle)/.test(layer.name)
  return { ...layer, text: main ? `Name ${speaker}` : 'Who they are' }
}

// ---- Reading the plan of a scene ----

export interface ShotState extends PlannedShot {
  layer: Layer
  chapter: Chapter | null
  filled: boolean
}

export const chapterAt = (chapters: readonly Chapter[], frame: number): Chapter | null => chapters.findLast((chapter) => chapter.frame <= frame) ?? null

/** The planned shots that still exist, in the order they are seen. */
export function shotsOf(scene: Pick<Scene, 'layers' | 'plan'>): ShotState[] {
  const layers = new Map(scene.layers.map((layer) => [layer.id, layer]))
  return (scene.plan?.shots ?? [])
    .flatMap((shot) => {
      const layer = layers.get(shot.layerId)
      return layer ? [{ ...shot, layer, chapter: chapterAt(scene.plan!.chapters, layer.inFrame), filled: !isPhotoSlot(layer) }] : []
    })
    .sort((a, b) => a.layer.inFrame - b.layer.inFrame)
}

export type CheckId = 'pictures' | 'sound' | 'music' | 'voice' | 'colour' | 'titles' | 'subtitles' | 'credits'
export interface Check {
  id: CheckId
  done: boolean
}

export type SoundRole = 'voice' | 'music' | 'effects'

/** What a sound is for, from where it came from. The sound of a video counts as voices. */
export function soundRole(project: Pick<Project, 'audioAssets'>, clip: { assetId: string; duration: number }): SoundRole {
  const asset = project.audioAssets.find(({ id }) => id === clip.assetId)
  if (!asset || /^(voice|narration|interview|dialog)/i.test(asset.name)) return 'voice'
  return asset.credit !== undefined || /^(song|music)-/.test(asset.id) || asset.durationSeconds > 20 ? 'music' : 'effects'
}

/** What a finished film has, and what this one has so far. */
export function checksOf(project: Project, scene: Scene): Check[] {
  const roles = new Set(scene.audio.filter(({ muted, volume }) => !muted && volume > 0).map((clip) => soundRole(project, clip)))
  const shown = scene.layers.filter(({ visible }) => visible)
  return [
    { id: 'pictures', done: shown.some(({ type }) => type === 'image' || type === 'video') && !shown.some((layer) => layer.type === 'image' && isSlotAsset(layer.assetId)) },
    { id: 'voice', done: roles.has('voice') || shown.some((layer) => layer.type === 'video' && !layer.muted && layer.volume > 0) },
    { id: 'music', done: roles.has('music') },
    { id: 'sound', done: roles.has('effects') },
    { id: 'colour', done: shown.some((layer) => (('adjustment' in layer && layer.adjustment) || layer.type === 'image' || layer.type === 'video') && !!layer.adjust) },
    { id: 'titles', done: shown.some((layer) => layer.type === 'text' && !layer.captions && !isCredits(layer)) },
    { id: 'subtitles', done: shown.some((layer) => layer.type === 'text' && (layer.captions?.length ?? 0) > 0) },
    { id: 'credits', done: shown.some(isCredits) },
  ]
}

const clock = (seconds: number) => {
  const whole = Math.floor(seconds)
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`
}

/** The lines YouTube turns into chapters: the first has to be at 0:00. */
export function chapterList(chapters: readonly Chapter[], fps: number): string {
  return chapters.map(({ name, frame }, index) => `${clock(index === 0 ? 0 : frame / fps)} ${name}`).join('\n')
}

/** A sheet to take along when filming. Opens in Excel, Google Sheets and Numbers. */
export function shotListCsv(scene: Scene, fps: number): string {
  const cell = (value: string | number) => {
    const text = String(value)
    // A leading = + - or @ would be read as a formula.
    return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`
  }
  const rows = shotsOf(scene).map((shot, index) => {
    const size = SHOT_SIZES[shot.size as ShotSize]
    const seconds = ((shot.layer.outFrame ?? scene.durationFrames) - shot.layer.inFrame) / fps
    return [index + 1, shot.chapter?.name ?? '', size?.name ?? shot.size, shot.what, seconds.toFixed(1), size?.how ?? '', shot.filled ? 'yes' : '']
  })
  return `\ufeff${[['Shot', 'Part', 'Size', 'What we see', 'Seconds', 'How', 'Filmed'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}

