/**
 * Transitions drawn on the graphics card, where one picture turns into the next.
 * This is the list and its settings; how each one looks is in
 * render/transition-shaders.ts. Every one of them also works on its own, for a
 * text or photo that arrives or leaves without another clip beside it.
 */

export const TRANSITION_GROUPS = [
  { id: 'soft', label: 'Soft' },
  { id: 'camera', label: 'Camera' },
  { id: 'light', label: 'Light' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'shapes', label: 'Shapes' },
  { id: 'depth', label: '3D' },
  { id: 'elements', label: 'Elements' },
] as const
export type TransitionGroup = (typeof TRANSITION_GROUPS)[number]['id']

export const DIRECTIONS = ['left', 'right', 'up', 'down'] as const
export type Direction = (typeof DIRECTIONS)[number]

interface Entry {
  id: string
  label: string
  group: TransitionGroup
  seconds: number
  /** Where it goes at first; without it, it has no direction. */
  direction?: Direction
  /** Its own colour, which can be changed. */
  color?: string
}

export const PRO_TRANSITIONS = [
  { id: 'dipBlack', label: 'Dip to black', group: 'soft', seconds: 1, color: '#000000' },
  { id: 'dipWhite', label: 'Dip to white', group: 'soft', seconds: 0.8, color: '#ffffff' },
  { id: 'blurDissolve', label: 'Blur dissolve', group: 'soft', seconds: 0.8 },
  { id: 'lumaFade', label: 'Luma fade', group: 'soft', seconds: 1 },
  { id: 'grainDissolve', label: 'Film grain', group: 'soft', seconds: 0.9 },
  { id: 'dreamGlow', label: 'Dream glow', group: 'soft', seconds: 1.2 },
  { id: 'noir', label: 'Through black & white', group: 'soft', seconds: 1.2 },
  { id: 'exposure', label: 'Overexpose', group: 'soft', seconds: 0.8 },
  { id: 'duotone', label: 'Duotone', group: 'soft', seconds: 1, color: '#d9a441' },

  { id: 'whip', label: 'Whip pan', group: 'camera', seconds: 0.5, direction: 'left' },
  { id: 'punchIn', label: 'Punch in', group: 'camera', seconds: 0.6 },
  { id: 'pullOut', label: 'Pull out', group: 'camera', seconds: 0.6 },
  { id: 'spin', label: 'Spin', group: 'camera', seconds: 0.7 },
  { id: 'twistZoom', label: 'Twist zoom', group: 'camera', seconds: 0.8 },
  { id: 'warpSpeed', label: 'Warp speed', group: 'camera', seconds: 0.7 },
  { id: 'shake', label: 'Impact shake', group: 'camera', seconds: 0.6 },
  { id: 'lensCrash', label: 'Lens bulge', group: 'camera', seconds: 0.7 },
  { id: 'push', label: 'Push', group: 'camera', seconds: 0.7, direction: 'left' },
  { id: 'coverSlide', label: 'Parallax slide', group: 'camera', seconds: 0.8, direction: 'left' },
  { id: 'stretch', label: 'Elastic stretch', group: 'camera', seconds: 0.6, direction: 'left' },
  { id: 'swing', label: 'Swing in', group: 'camera', seconds: 1 },
  { id: 'rackFocus', label: 'Rack focus', group: 'camera', seconds: 1 },
  { id: 'shutter', label: 'Camera shutter', group: 'camera', seconds: 0.7 },
  { id: 'blink', label: 'Eye blink', group: 'camera', seconds: 0.8 },

  { id: 'leak', label: 'Light leak', group: 'light', seconds: 1.1, direction: 'left', color: '#ff7a2e' },
  { id: 'filmBurn', label: 'Film burn', group: 'light', seconds: 1 },
  { id: 'flash', label: 'Flash bulb', group: 'light', seconds: 0.6, color: '#ffffff' },
  { id: 'sweep', label: 'Light sweep', group: 'light', seconds: 0.9, direction: 'right', color: '#ffd27a' },
  { id: 'flare', label: 'Lens flare', group: 'light', seconds: 1, color: '#7db8ff' },
  { id: 'prism', label: 'Prism', group: 'light', seconds: 0.9 },
  { id: 'rays', label: 'Sun rays', group: 'light', seconds: 1, color: '#ffd9a0' },
  { id: 'bokeh', label: 'Bokeh lights', group: 'light', seconds: 1.2, color: '#ffb765' },
  { id: 'neonTrace', label: 'Neon outlines', group: 'light', seconds: 1, color: '#ff3fd0' },

  { id: 'rgbSplit', label: 'Colour split', group: 'glitch', seconds: 0.5 },
  { id: 'glitchBlocks', label: 'Glitch blocks', group: 'glitch', seconds: 0.6 },
  { id: 'datamosh', label: 'Pixel drag', group: 'glitch', seconds: 0.9, direction: 'down' },
  { id: 'vhs', label: 'VHS tracking', group: 'glitch', seconds: 0.8 },
  { id: 'tvStatic', label: 'TV static', group: 'glitch', seconds: 0.6 },
  { id: 'tvOff', label: 'TV switch-off', group: 'glitch', seconds: 0.9, color: '#050505' },
  { id: 'pixelate', label: 'Pixelate', group: 'glitch', seconds: 0.8 },
  { id: 'hologram', label: 'Hologram scan', group: 'glitch', seconds: 1, direction: 'down', color: '#3fe0ff' },
  { id: 'hexagons', label: 'Hexagons', group: 'glitch', seconds: 0.9, direction: 'right', color: '#ffffff' },

  { id: 'clock', label: 'Clock wipe', group: 'shapes', seconds: 0.9 },
  { id: 'iris', label: 'Circle', group: 'shapes', seconds: 0.8, color: '#ffffff' },
  { id: 'heart', label: 'Heart', group: 'shapes', seconds: 1, color: '#ff5b7f' },
  { id: 'star', label: 'Star', group: 'shapes', seconds: 0.9, color: '#ffc83d' },
  { id: 'diamond', label: 'Diamond', group: 'shapes', seconds: 0.8, color: '#ffffff' },
  { id: 'blinds', label: 'Blinds', group: 'shapes', seconds: 0.8, direction: 'down' },
  { id: 'doors', label: 'Split open', group: 'shapes', seconds: 0.8, direction: 'left' },
  { id: 'diagonal', label: 'Colour bands', group: 'shapes', seconds: 0.9, direction: 'right', color: '#d9a441' },
  { id: 'zigzag', label: 'Zigzag', group: 'shapes', seconds: 0.8, direction: 'right', color: '#ffffff' },
  { id: 'checker', label: 'Checkerboard', group: 'shapes', seconds: 0.9 },
  { id: 'slices', label: 'Slices', group: 'shapes', seconds: 0.8, direction: 'left' },
  { id: 'brush', label: 'Brush strokes', group: 'shapes', seconds: 1.1 },
  { id: 'tear', label: 'Torn paper', group: 'shapes', seconds: 0.9, direction: 'right', color: '#fbf8f1' },
  { id: 'halftone', label: 'Comic dots', group: 'shapes', seconds: 0.9, direction: 'right' },
  { id: 'mosaicTiles', label: 'Growing tiles', group: 'shapes', seconds: 0.9, direction: 'right' },

  { id: 'cube', label: 'Cube turn', group: 'depth', seconds: 0.9, direction: 'left', color: '#0b0b0d' },
  { id: 'flip', label: 'Card flip', group: 'depth', seconds: 0.8, direction: 'left', color: '#0b0b0d' },
  { id: 'doorway', label: 'Open doors', group: 'depth', seconds: 1, color: '#0b0b0d' },
  { id: 'fold', label: 'Paper fold', group: 'depth', seconds: 0.9, direction: 'left' },
  { id: 'pageCurl', label: 'Page turn', group: 'depth', seconds: 1, direction: 'left' },
  { id: 'tileFlip', label: 'Flip tiles', group: 'depth', seconds: 1.1, color: '#0b0b0d' },
  { id: 'tumble', label: 'Fall away', group: 'depth', seconds: 0.9 },
  { id: 'cardSwap', label: 'Card swap', group: 'depth', seconds: 0.9, direction: 'left', color: '#0b0b0d' },

  { id: 'burn', label: 'Burn away', group: 'elements', seconds: 1.2, color: '#ff7a1f' },
  { id: 'ripple', label: 'Water drop', group: 'elements', seconds: 1.1 },
  { id: 'ink', label: 'Ink spread', group: 'elements', seconds: 1.2 },
  { id: 'smoke', label: 'Smoke', group: 'elements', seconds: 1.2, color: '#8b8f98' },
  { id: 'clouds', label: 'Through the clouds', group: 'elements', seconds: 1.2, color: '#ffffff' },
  { id: 'glass', label: 'Breaking glass', group: 'elements', seconds: 1 },
  { id: 'swirl', label: 'Swirl', group: 'elements', seconds: 0.9 },
  { id: 'melt', label: 'Melt', group: 'elements', seconds: 1.1 },
  { id: 'wind', label: 'Blown away', group: 'elements', seconds: 1, direction: 'right' },
  { id: 'kaleido', label: 'Kaleidoscope', group: 'elements', seconds: 1 },
  { id: 'liquid', label: 'Liquid', group: 'elements', seconds: 1 },
  { id: 'glitter', label: 'Glitter', group: 'elements', seconds: 1.1, direction: 'right', color: '#ffd76a' },
] as const satisfies readonly Entry[]

/** What people reach for first. */
export const POPULAR_TRANSITIONS = ['whip', 'blurDissolve', 'punchIn', 'filmBurn', 'spin', 'leak', 'glass', 'rgbSplit', 'pageCurl', 'cube', 'burn', 'flash', 'ink', 'twistZoom', 'tear', 'dipBlack', 'neonTrace'] as const satisfies readonly (typeof PRO_TRANSITIONS)[number]['id'][]

export type ProTransitionId = (typeof PRO_TRANSITIONS)[number]['id']
export const PRO_TRANSITION_IDS = PRO_TRANSITIONS.map(({ id }) => id) as [ProTransitionId, ...ProTransitionId[]]

const BY_ID = new Map<string, Entry>(PRO_TRANSITIONS.map((entry) => [entry.id, entry]))

export const isPro = (kind: string): kind is ProTransitionId => BY_ID.has(kind)
export const proTransition = (id: ProTransitionId): Entry => BY_ID.get(id)!
