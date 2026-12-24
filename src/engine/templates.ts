import type { BezierCurve } from '../utils/bezier'
import { colorToNumber } from '../utils/color'
import { upsertKeyframe } from './animation'
import { addLayer } from './layer-operations'
import { createLayer, createProject } from './project-factory'
import type { AnimatableProperty, EasingName, Layer, Project, ShapeLayerType, TextLayer } from './types'

/** Starting points for new projects. They are built from ordinary layers and keyframes, so everything is editable. */
export interface ProjectTemplate {
  id: string
  name: string
  description: string
  /** Frame shown in the still thumbnail. */
  posterFrame: number
  create: () => Project
}

type KeySpec = [frame: number, value: number | string, easing?: EasingName | BezierCurve]
type Tracks = Partial<Record<AnimatableProperty, KeySpec[]>>
type LayerSpec = Partial<Omit<TextLayer, 'type' | 'animation'>> & { cornerRadius?: number; animate?: Tracks }

const OVERSHOOT: BezierCurve = [0.34, 1.56, 0.64, 1]

function build(type: ShapeLayerType, name: string, { animate = {}, ...props }: LayerSpec): Layer {
  let layer = { ...createLayer(type, { name, x: 0, y: 0 }), ...props } as Layer
  for (const [property, keys] of Object.entries(animate) as [AnimatableProperty, KeySpec[]][]) {
    for (const [frame, value, easing = 'easeOut'] of keys) {
      const custom = Array.isArray(easing)
      layer = upsertKeyframe(
        layer,
        property,
        frame,
        typeof value === 'string' ? colorToNumber(value) : value,
        custom ? 'custom' : easing,
        custom ? easing : undefined,
      )
    }
  }
  return layer
}

function assemble(name: string, durationFrames: number, background: string, layers: Layer[], size = { width: 1280, height: 720 }): Project {
  const project = createProject({ name, durationFrames, background, ...size })
  project.scenes[0].layers = layers.reduce<Layer[]>((stack, layer) => addLayer(stack, layer), [])
  return project
}

const titleReveal = () =>
  assemble('Title reveal', 120, '#0f1a30', [
    build('rectangle', 'Accent line', {
      x: 160,
      y: 270,
      height: 8,
      fill: '#ffb454',
      cornerRadius: 4,
      animate: { width: [[0, 1], [22, 180], [98, 180, 'easeIn'], [114, 1]] },
    }),
    build('text', 'Title', {
      x: 160,
      width: 960,
      height: 116,
      fontSize: 96,
      fontStyle: 'bold',
      fill: '#ffffff',
      text: 'Your big title',
      animate: { y: [[8, 360], [30, 306]], opacity: [[8, 0], [28, 1], [98, 1, 'easeIn'], [112, 0]] },
    }),
    build('text', 'Subtitle', {
      x: 160,
      width: 960,
      height: 44,
      fontSize: 36,
      fill: '#9fb4d9',
      text: 'And a line that says why it matters',
      animate: { y: [[18, 462], [40, 434]], opacity: [[18, 0], [38, 1], [94, 1, 'easeIn'], [108, 0]] },
    }),
  ])

const logoIntro = () =>
  assemble('Logo intro', 90, '#fff4e8', [
    build('circle', 'Badge', {
      fill: '#ff6b4a',
      animate: {
        x: [[0, 475, OVERSHOOT], [18, 370]],
        y: [[0, 360, OVERSHOOT], [18, 255]],
        width: [[0, 1, OVERSHOOT], [18, 210]],
        height: [[0, 1, OVERSHOOT], [18, 210]],
      },
    }),
    build('rectangle', 'Mark', {
      x: 430,
      y: 315,
      width: 90,
      height: 90,
      cornerRadius: 18,
      fill: '#fff4e8',
      animate: { rotation: [[10, -135], [34, 45]], opacity: [[10, 0], [20, 1]] },
    }),
    build('text', 'Brand name', {
      y: 322,
      width: 420,
      height: 90,
      fontSize: 76,
      fontStyle: 'bold',
      fill: '#33211b',
      text: 'Brand',
      animate: { x: [[22, 560], [42, 620]], opacity: [[22, 0], [40, 1]] },
    }),
  ])

const lowerThird = () =>
  assemble('Lower third', 120, '#2b4a43', [
    build('rectangle', 'Bar', {
      y: 500,
      width: 560,
      height: 130,
      fill: '#f4efe2',
      cornerRadius: 10,
      animate: { x: [[0, -580], [20, 80], [98, 80, 'easeIn'], [116, -580]] },
    }),
    build('rectangle', 'Edge', {
      y: 500,
      width: 14,
      height: 130,
      fill: '#e2503f',
      cornerRadius: 7,
      animate: { x: [[0, -580], [16, 80], [102, 80, 'easeIn'], [118, -580]] },
    }),
    build('text', 'Name', {
      y: 518,
      width: 480,
      height: 58,
      fontSize: 46,
      fontStyle: 'bold',
      fill: '#22332f',
      text: 'Full name',
      animate: { x: [[6, -520], [26, 124], [98, 124, 'easeIn'], [114, -520]] },
    }),
    build('text', 'Role', {
      y: 578,
      width: 480,
      height: 34,
      fontSize: 26,
      fill: '#5d6f69',
      text: 'What they do',
      animate: { x: [[10, -520], [30, 124], [96, 124, 'easeIn'], [112, -520]] },
    }),
  ])

const bouncingDots = () =>
  assemble(
    'Bouncing dots',
    48,
    '#17131f',
    ['#ff5d8f', '#ffd166', '#4cc9a6'].map((fill, index) => {
      const start = index * 6
      return build('circle', `Dot ${index + 1}`, {
        x: 470 + index * 130,
        width: 80,
        height: 80,
        fill,
        animate: {
          y: [[start, 360, 'easeOut'], [start + 12, 220, 'easeIn'], [start + 24, 360]],
          fill: [[start, fill, 'easeOut'], [start + 12, '#ffffff', 'easeIn'], [start + 24, fill]],
        },
      })
    }),
  )

const quotePost = () =>
  assemble(
    'Quote post',
    150,
    '#e9f0ff',
    [
      build('circle', 'Shape 1', { x: -160, width: 560, height: 560, fill: '#c3d5ff', animate: { y: [[0, -200, 'easeInOut'], [149, -90]] } }),
      build('circle', 'Shape 2', { x: 700, width: 520, height: 520, fill: '#ffd9c7', animate: { y: [[0, 760, 'easeInOut'], [149, 640]] } }),
      build('text', 'Quote', {
        x: 130,
        width: 820,
        height: 346,
        fontSize: 96,
        fontStyle: 'bold',
        fill: '#1c2b52',
        text: 'Make something worth sharing.',
        animate: { y: [[4, 400], [30, 340]], opacity: [[4, 0], [28, 1]] },
      }),
      build('text', 'Author', {
        x: 130,
        y: 730,
        width: 820,
        height: 48,
        fontSize: 40,
        fill: '#5b6a92',
        text: 'Author name',
        animate: { opacity: [[30, 0], [50, 1]] },
      }),
    ],
    { width: 1080, height: 1080 },
  )

export const TEMPLATES: readonly ProjectTemplate[] = [
  { id: 'title-reveal', name: 'Title reveal', description: 'Openers and section titles', posterFrame: 60, create: titleReveal },
  { id: 'logo-intro', name: 'Logo intro', description: 'A mark that pops in, then a name', posterFrame: 60, create: logoIntro },
  { id: 'lower-third', name: 'Lower third', description: 'Name tags for video', posterFrame: 60, create: lowerThird },
  { id: 'bouncing-dots', name: 'Bouncing dots', description: 'A short loop for loading screens', posterFrame: 14, create: bouncingDots },
  { id: 'quote-post', name: 'Quote post', description: 'Square, for social feeds', posterFrame: 90, create: quotePost },
]

export const BLANK_SIZES = [
  { id: 'blank', name: 'Landscape', width: 1280, height: 720 },
  { id: 'blank-square', name: 'Square', width: 1080, height: 1080 },
  { id: 'blank-portrait', name: 'Portrait', width: 1080, height: 1920 },
] as const
