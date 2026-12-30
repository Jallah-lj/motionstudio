import type { OverlayId } from './edit-overlays'
import type { StageId } from './edit-stages'
import type { FrameId, PropId } from './props'
import type { LOOKS } from './layer-looks'
import type { LayerEffect } from './pro-effects'
import type { Gradient, SolidMaterial, TextLayer } from './types'

/** How a picture arrives. It lands on the beat, so the movement begins a little before it. */
export type Cut =
  | 'hard' | 'fade' | 'pushLeft' | 'pushRight' | 'pushUp' | 'pushDown' | 'zoom' | 'spin'
  // A camera swung from one picture to the next, blurred by its speed.
  | 'whipLeft' | 'whipRight' | 'whipUp' | 'whipDown'
  /** Flies through the picture into the next one. */
  | 'warp'
  /** Upright strips, and level ones. */
  | 'slices' | 'bands'
  /** A slanted edge with two bars of colour. */
  | 'wipe'
  // Opens from the middle in this shape.
  | 'iris' | 'diamond' | 'heart'
  /** The picture before parts in two. */
  | 'doors'
  /** Grows out of the middle, one copy after another. */
  | 'echo'
  | 'glitch'
  // For cards: turning over, and springing up.
  | 'flip' | 'pop'
/** What a picture does while it is shown. */
export type Move = 'in' | 'out' | 'left' | 'right' | 'punch' | 'shake' | 'ramp' | 'sway'

export const STYLE_GROUPS = [
  { id: 'cinema', name: 'Cinematic' },
  { id: 'action', name: 'Action' },
  { id: 'social', name: 'Social' },
  { id: 'elegant', name: 'Elegant' },
  { id: 'retro', name: 'Retro' },
  { id: 'business', name: 'Business' },
  { id: 'moments', name: 'Moments' },
] as const
export type StyleGroup = (typeof STYLE_GROUPS)[number]['id']

export interface EditStyle {
  id: string
  group: StyleGroup
  name: string
  hint: string
  look: (typeof LOOKS)[number]['id']
  /** Seconds a picture is usually shown. */
  pace: number
  /** `full` fills the canvas, `framed` has gold frames, `prints` pile up on a table, `magazine` lays out two at a time; the rest is in edit-stages.ts. */
  stage: 'full' | 'framed' | 'prints' | 'magazine' | StageId
  /** Taken in turn. */
  cuts: readonly Cut[]
  /** Frames a picture needs to arrive. */
  arrive: number
  moves: readonly Move[]
  /** A white flash on every so many cuts; 0 for none. */
  flashEvery: number
  /** What lies over the pictures. */
  extras: readonly ('confetti' | 'bars' | 'leaks' | 'bokeh' | 'streaks' | OverlayId)[]
  title: 'rise' | 'stamp' | 'slide' | 'type' | 'letters' | 'words' | 'whip' | 'pop' | 'scatter' | 'flicker' | 'swing' | 'spin' | 'drop' | 'marker' | 'slab' | 'echo'
  /** A solid object that turns in the light; `solid` says of what. */
  | 'solid'
  /** What makes the title readable. */
  titleBack: 'shade' | 'card' | 'none'
  font: string
  fontStyle: TextLayer['fontStyle']
  textColor: string
  textGradient?: Gradient
  accent: string
  /** Where the title stands; low when absent. */
  place?: 'middle'
  align?: 'left'
  capitals?: boolean
  /** Nearly every word on a line of its own, very large. */
  stacked?: boolean
  /** Height of the letters as a share of the canvas' shorter side, when lines are short enough. Small and wide apart looks like film credits. */
  size?: number
  solid?: SolidMaterial
  /** Effects over the finished film, under the words. Without it, what suits the group. */
  finish?: readonly LayerEffect[]
  /** Room between letters, in percent of their size. */
  spacing?: number
  /** A short line of colour above the title. */
  rule?: boolean
  /** Red and blue light come apart for a moment on each cut. */
  colourSplit?: boolean
  /** Behind cards: the colour in the middle and at the edge. Without it, a blurred copy of the picture where the stage has one. */
  ground?: readonly [string, string]
  /** Sheets of colour of the poster stage, taken in turn. */
  blocks?: readonly string[]
  /** Corners 0..1 and edge as a share of the canvas; tilt in degrees. */
  card?: { radius?: number; edge?: number; edgeColor?: string; tilt?: number; /** Light around it instead of a shadow. */ glow?: string }
  /** What the pictures are shown on, and the materials of the room. */
  scene?: { id: FrameId; wall?: PropId; floor?: PropId }
}

// The two fonts that come with the app first, then what computers and phones have.
const SANS = 'Geist Variable, Inter, Segoe UI, sans-serif'
const DIDONE = 'Bodoni Moda Variable, Didot, Bodoni MT, Georgia, serif'
const TIGHT = 'Anton, Impact, Haettenschweiler, Arial Narrow, sans-serif-condensed, sans-serif'
const HEAVY = 'Archivo Black, Arial Black, Geist Variable, Arial, sans-serif'
const BOOK = 'Cormorant Variable, Garamond, Georgia, serif'
const SCRIPT = 'Pinyon Script, Snell Roundhand, cursive'
const HAND = 'Caveat Variable, Segoe Print, Bradley Hand, cursive'
const MONO = 'Geist Mono Variable, Courier New, monospace'

const GOLD_TEXT: Gradient = { type: 'linear', angle: 25, color: '#fdf0c4', startOpacity: 1, endOpacity: 1 }

export const EDIT_STYLES = [
  {
    id: 'feature-film', group: 'cinema', name: 'Feature film', hint: 'Slow camera, film light, quiet credits', look: 'cinematic', pace: 3.4, stage: 'full',
    cuts: ['fade', 'hard', 'fade'], arrive: 20, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['bars'],
    title: 'letters', titleBack: 'shade', font: BOOK, fontStyle: 'normal', textColor: '#f8f1e2', accent: '#d8b880', capitals: true, spacing: 34, size: 0.078, place: 'middle',
    finish: [{ kind: 'halation', strength: 44, size: 45, color: '#ff4a1c' }, { kind: 'film16', strength: 26, size: 30 }],
  },
  {
    id: 'epic-trailer', group: 'cinema', name: 'Epic trailer', hint: 'Solid gold title, hard beats, flares', look: 'moody', pace: 1.8, stage: 'full',
    cuts: ['hard', 'warp', 'hard', 'fade'], arrive: 14, moves: ['ramp', 'in', 'punch', 'out'], flashEvery: 6, extras: ['bars', 'embers'],
    title: 'solid', solid: 'gold', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffb347', capitals: true, spacing: 6, size: 0.17, place: 'middle',
    finish: [{ kind: 'anamorphic', strength: 46, size: 50, color: '#ffb066' }, { kind: 'film16', strength: 20, size: 30 }],
  },
  {
    id: 'music-video', group: 'cinema', name: 'Music video', hint: 'Speed ramps, blue streaks, chrome words', look: 'night', pace: 1.2, stage: 'full',
    cuts: ['whipLeft', 'hard', 'warp', 'hard', 'whipRight'], arrive: 12, moves: ['ramp', 'sway', 'ramp', 'punch'], flashEvery: 0, extras: ['flare'],
    title: 'solid', solid: 'chrome', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#5aa2ff', capitals: true, spacing: 3, size: 0.22, stacked: true, place: 'middle',
    finish: [{ kind: 'anamorphic', strength: 40, size: 55, color: '#4d9bff' }],
  },
  {
    id: 'brand-film', group: 'business', name: 'Brand film', hint: 'Calm, bright and exact, like a launch', look: 'studio', pace: 2.8, stage: 'full',
    cuts: ['fade', 'pushUp', 'fade', 'doors'], arrive: 18, moves: ['in', 'right', 'out', 'left'], flashEvery: 0, extras: [],
    title: 'words', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffffff', size: 0.105, spacing: -2, place: 'middle',
    finish: [{ kind: 'dreamGlow', strength: 16, size: 50 }],
  },
  {
    id: 'celebration', group: 'moments', name: 'Celebration', hint: 'Gold titles, confetti and flashes', look: 'gold', pace: 1.6, stage: 'full',
    cuts: ['zoom', 'pushLeft', 'zoom', 'pushUp', 'spin'], arrive: 9, moves: ['punch', 'in', 'punch', 'out'], flashEvery: 4, extras: ['confetti'],
    title: 'solid', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#d9a93f', textGradient: GOLD_TEXT, accent: '#e8c25a', solid: 'gold', size: 0.17,
  },
  {
    id: 'luxury', group: 'elegant', name: 'Luxury', hint: 'Gold frames gliding on black', look: 'none', pace: 2.4, stage: 'framed',
    cuts: ['pushUp', 'pushLeft', 'pushDown', 'pushRight'], arrive: 16, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'normal', textColor: '#d9a93f', textGradient: GOLD_TEXT, accent: '#d9b95b', capitals: true, spacing: 18, size: 0.085,
  },
  {
    id: 'cinematic', group: 'cinema', name: 'Cinematic', hint: 'Film bars, light leaks, slow moves', look: 'cinematic', pace: 3, stage: 'full',
    cuts: ['fade'], arrive: 16, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['leaks', 'bars'],
    title: 'letters', titleBack: 'shade', font: BOOK, fontStyle: 'normal', textColor: '#ffffff', accent: '#ff9a4a', capitals: true, spacing: 24, size: 0.09, place: 'middle',
  },
  {
    id: 'energetic', group: 'action', name: 'Energetic', hint: 'Spins, whips and colour streaks', look: 'vivid', pace: 0.8, stage: 'full',
    cuts: ['pushLeft', 'zoom', 'spin', 'pushUp', 'hard', 'pushRight', 'zoom', 'pushDown'], arrive: 6, moves: ['shake', 'punch', 'punch', 'shake'], flashEvery: 6, extras: ['streaks'],
    title: 'stamp', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffe94a', accent: '#ff2e63',
  },
  {
    id: 'memories', group: 'moments', name: 'Memories', hint: 'Printed photos dropping on a table', look: 'faded', pace: 1.6, stage: 'prints',
    cuts: ['zoom'], arrive: 9, moves: ['in'], flashEvery: 0, extras: [],
    title: 'type', titleBack: 'card', font: HAND, fontStyle: 'normal', textColor: '#3b2a1a', accent: '#fbf7ee', size: 0.17,
  },
  {
    id: 'magazine', group: 'elegant', name: 'Magazine', hint: 'Pages with two photos sliding in', look: 'none', pace: 2.4, stage: 'magazine',
    cuts: ['pushLeft', 'pushRight'], arrive: 14, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'slide', titleBack: 'card', font: DIDONE, fontStyle: 'bold', textColor: '#17120a', accent: '#f1ebdf', size: 0.12,
  },
  {
    id: 'dreamy', group: 'elegant', name: 'Dreamy', hint: 'Soft glow and floating lights', look: 'faded', pace: 2.8, stage: 'full',
    cuts: ['fade'], arrive: 22, moves: ['in', 'right', 'out', 'left'], flashEvery: 0, extras: ['bokeh'],
    title: 'rise', titleBack: 'shade', font: SCRIPT, fontStyle: 'normal', textColor: '#fff6ea', accent: '#ffd9a8', size: 0.21, place: 'middle',
  },
  {
    id: 'clean', group: 'business', name: 'Clean', hint: 'Smooth slides, for business', look: 'none', pace: 2.2, stage: 'full',
    cuts: ['pushLeft', 'pushUp'], arrive: 14, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'words', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffffff', align: 'left', size: 0.115,
  },
  {
    id: 'blockbuster', group: 'cinema', name: 'Blockbuster', hint: 'Trailer beats, blue light, big letters', look: 'teal', pace: 1.9, stage: 'full',
    cuts: ['warp', 'hard', 'doors', 'warp'], arrive: 14, moves: ['ramp', 'in', 'ramp', 'out'], flashEvery: 5, extras: ['flare', 'bars', 'embers'],
    title: 'letters', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#4aa8ff', stacked: true, capitals: true, spacing: 10, place: 'middle',
  },
  {
    id: 'noir', group: 'cinema', name: 'Noir', hint: 'Black and white with slow slanted light', look: 'noir', pace: 2.8, stage: 'full',
    cuts: ['doors', 'fade', 'wipe'], arrive: 18, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['bars'],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#d8d8d8', capitals: true, spacing: 20, size: 0.1, place: 'middle', finish: [{ kind: 'film16', strength: 30, size: 30 }],
  },
  {
    id: 'travel-film', group: 'cinema', name: 'Travel film', hint: 'Whip pans from place to place', look: 'teal', pace: 1.5, stage: 'full',
    cuts: ['whipLeft', 'whipUp', 'whipRight', 'whipDown'], arrive: 13, moves: ['ramp', 'in', 'left', 'right'], flashEvery: 0, extras: ['counter'],
    title: 'words', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffb703', capitals: true, rule: true, align: 'left',
  },
  {
    id: 'documentary', group: 'cinema', name: 'Documentary', hint: 'Quiet moves, numbers and a fine frame', look: 'film', pace: 3.2, stage: 'full',
    cuts: ['fade', 'doors'], arrive: 18, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['line', 'counter'],
    title: 'words', titleBack: 'shade', font: BOOK, fontStyle: 'bold', textColor: '#f7f1e3', accent: '#e0c48a', align: 'left', rule: true, size: 0.105,
  },
  {
    id: 'film-burn', group: 'cinema', name: 'Film burn', hint: 'Warm light burns through each cut', look: 'film', pace: 2.0, stage: 'full',
    cuts: ['fade', 'hard'], arrive: 14, moves: ['sway', 'in', 'sway', 'out'], flashEvery: 0, extras: ['burn'],
    title: 'rise', titleBack: 'shade', font: BOOK, fontStyle: 'italic', textColor: '#fff3d9', accent: '#ff8a3d', size: 0.13, place: 'middle',
  },
  {
    id: 'dark-energy', group: 'cinema', name: 'Dark energy', hint: 'Moody rush with sparks in the air', look: 'moody', pace: 1.3, stage: 'full',
    cuts: ['warp', 'slices', 'warp', 'bands'], arrive: 14, moves: ['ramp', 'punch', 'ramp', 'in'], flashEvery: 0, extras: ['embers', 'flare'],
    title: 'flicker', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffe2c2', accent: '#ff5a1f', stacked: true, capitals: true, spacing: 6, place: 'middle',
  },
  {
    id: 'aurora', group: 'cinema', name: 'Night lights', hint: 'Neon city colours and drifting glow', look: 'night', pace: 2.2, stage: 'full',
    cuts: ['iris', 'fade', 'warp'], arrive: 16, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['bokeh', 'flare'],
    title: 'letters', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#eaf6ff', accent: '#8f5bff', spacing: 4, size: 0.12, place: 'middle',
  },
  {
    id: 'widescreen', group: 'cinema', name: 'Storyteller', hint: 'Cards of film floating in the dark', look: 'cinematic', pace: 2.6, stage: 'float',
    cuts: ['fade', 'pushLeft', 'fade', 'pushRight'], arrive: 18, moves: ['in'], flashEvery: 0, extras: ['bars'],
    title: 'words', titleBack: 'shade', font: BOOK, fontStyle: 'normal', textColor: '#ffffff', accent: '#c9a66b', ground: ['#23262c', '#060708'], card: { radius: 0.02, tilt: 0 }, size: 0.085, capitals: true, spacing: 22,
  },
  {
    id: 'velocity', group: 'action', name: 'Velocity', hint: 'Rush, slow, rush, right on the beat', look: 'vivid', pace: 1.1, stage: 'full',
    cuts: ['warp', 'whipLeft', 'warp', 'whipRight'], arrive: 12, moves: ['ramp'], flashEvery: 4, extras: ['flare'],
    title: 'whip', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#00d4ff', colourSplit: true, stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'glitch', group: 'action', name: 'Glitch', hint: 'Torn pictures and split colours', look: 'night', pace: 0.9, stage: 'full',
    cuts: ['glitch', 'hard', 'glitch', 'bands'], arrive: 9, moves: ['punch', 'shake', 'in', 'punch'], flashEvery: 0, extras: ['recording'],
    title: 'flicker', titleBack: 'shade', font: MONO, fontStyle: 'bold', textColor: '#ffffff', accent: '#00ffd5', colourSplit: true, stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'match-day', group: 'action', name: 'Match day', hint: 'Slanted wipes in team colours', look: 'studio', pace: 1.1, stage: 'full',
    cuts: ['wipe', 'slices', 'wipe', 'whipLeft'], arrive: 13, moves: ['punch', 'ramp', 'in', 'punch'], flashEvery: 0, extras: ['shapes'],
    title: 'slab', titleBack: 'none', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#e01b3c', capitals: true,
  },
  {
    id: 'street', group: 'action', name: 'Street', hint: 'Colour washes, crosses and dots', look: 'studio', pace: 1.1, stage: 'full',
    cuts: ['slices', 'whipUp', 'hard', 'wipe'], arrive: 12, moves: ['punch', 'in', 'ramp', 'left'], flashEvery: 0, extras: ['wash', 'shapes', 'dots'],
    title: 'whip', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#e6123d', stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'workout', group: 'action', name: 'Workout', hint: 'Hard hits, shakes and running words', look: 'moody', pace: 0.8, stage: 'full',
    cuts: ['whipLeft', 'hard', 'whipRight', 'bands'], arrive: 10, moves: ['shake', 'punch', 'shake', 'ramp'], flashEvery: 3, extras: ['ticker'],
    title: 'stamp', titleBack: 'shade', font: HEAVY, fontStyle: 'bold', textColor: '#d8ff3e', accent: '#d8ff3e', stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'gaming', group: 'action', name: 'Gaming', hint: 'Neon glitches and a targeting frame', look: 'night', pace: 0.9, stage: 'full',
    cuts: ['glitch', 'warp', 'slices'], arrive: 11, moves: ['ramp', 'shake', 'punch'], flashEvery: 0, extras: ['corners', 'shapes'],
    title: 'scatter', titleBack: 'shade', font: HEAVY, fontStyle: 'bold', textColor: '#7dffb2', accent: '#b14bff', colourSplit: true, stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'drift', group: 'action', name: 'Night drive', hint: 'Streaks of light and sideways whips', look: 'teal', pace: 1.2, stage: 'full',
    cuts: ['whipLeft', 'whipLeft', 'warp', 'whipRight'], arrive: 12, moves: ['left', 'ramp', 'right', 'ramp'], flashEvery: 0, extras: ['streaks', 'flare'],
    title: 'whip', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ff3d2e', capitals: true,
  },
  {
    id: 'shutter', group: 'action', name: 'Shutter', hint: 'Pictures cut into strips on the beat', look: 'vivid', pace: 1.2, stage: 'full',
    cuts: ['slices', 'bands'], arrive: 13, moves: ['in', 'punch', 'out', 'punch'], flashEvery: 0, extras: ['dots'],
    title: 'echo', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ffe600', capitals: true, place: 'middle',
  },
  {
    id: 'pop-art', group: 'social', name: 'Pop art', hint: 'Sheets of colour and bouncing shapes', look: 'vivid', pace: 1.4, stage: 'poster',
    cuts: ['pushLeft'], arrive: 13, moves: ['in'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: HEAVY, fontStyle: 'bold', textColor: '#17120a', accent: '#ffffff', capitals: true, blocks: ['#ffd23f', '#ff5d8f', '#2ec4b6', '#5b7cfa'], card: { radius: 0.08, edge: 0.012, tilt: 4 },
  },
  {
    id: 'product-drop', group: 'social', name: 'Product drop', hint: 'Bold colour behind every product', look: 'studio', pace: 1.6, stage: 'poster',
    cuts: ['pushLeft'], arrive: 14, moves: ['in'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#111111', capitals: true, blocks: ['#ff6b35', '#f7f0e4', '#1f4bff'], card: { radius: 0.1, tilt: 3 },
  },
  {
    id: 'carousel', group: 'social', name: 'Carousel', hint: 'A turning row of cards', look: 'none', pace: 1.7, stage: 'carousel',
    cuts: ['pushLeft'], arrive: 15, moves: ['in'], flashEvery: 0, extras: [],
    title: 'pop', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#7c9cff', card: { radius: 0.1 }, ground: ['#2a3358', '#0a0d1a'],
  },
  {
    id: 'card-swipe', group: 'social', name: 'Card swipe', hint: 'Throw one card off, see the next', look: 'none', pace: 1.5, stage: 'deck',
    cuts: ['pushLeft'], arrive: 14, moves: ['in'], flashEvery: 0, extras: [],
    title: 'pop', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff4f79', ground: ['#ffb199', '#ff3868'], card: { radius: 0.09 },
  },
  {
    id: 'split-screen', group: 'social', name: 'Split screen', hint: 'Two pictures at once, always moving', look: 'vivid', pace: 1.8, stage: 'split',
    cuts: ['pushLeft'], arrive: 14, moves: ['in'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#17120a', accent: '#ffe14d', capitals: true, ground: ['#111111', '#111111'],
  },
  {
    id: 'vlog', group: 'social', name: 'Vlog', hint: 'A recording frame and quick jumps', look: 'airy', pace: 1.5, stage: 'full',
    cuts: ['hard', 'whipLeft', 'hard', 'warp'], arrive: 12, moves: ['punch', 'in', 'punch', 'right'], flashEvery: 0, extras: ['recording'],
    title: 'marker', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff4d4d',
  },
  {
    id: 'trending', group: 'social', name: 'Trending', hint: 'Echo zooms with words running by', look: 'vivid', pace: 1.2, stage: 'full',
    cuts: ['echo', 'warp', 'echo', 'whipUp'], arrive: 14, moves: ['punch', 'ramp', 'in', 'punch'], flashEvery: 0, extras: ['ticker'],
    title: 'pop', titleBack: 'shade', font: HEAVY, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff2e88', stacked: true, capitals: true, place: 'middle',
  },
  {
    id: 'fashion', group: 'social', name: 'Fashion week', hint: 'Tall windows and thin letters', look: 'studio', pace: 1.6, stage: 'panels',
    cuts: ['pushUp'], arrive: 14, moves: ['in'], flashEvery: 0, extras: ['line'],
    title: 'echo', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffffff', capitals: true, place: 'middle', ground: ['#1a1a1a', '#000000'],
  },
  {
    id: 'foodie', group: 'social', name: 'Foodie', hint: 'Juicy colours and round openings', look: 'vivid', pace: 1.6, stage: 'full',
    cuts: ['iris', 'pushUp', 'iris', 'pushLeft'], arrive: 14, moves: ['in', 'out', 'punch'], flashEvery: 0, extras: ['shapes'],
    title: 'swing', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff8c1a',
  },
  {
    id: 'wedding-film', group: 'elegant', name: 'Wedding film', hint: 'Falling petals and soft light', look: 'portrait', pace: 3.0, stage: 'full',
    cuts: ['fade'], arrive: 22, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['petals', 'line'],
    title: 'words', titleBack: 'shade', font: SCRIPT, fontStyle: 'normal', textColor: '#fffaf3', accent: '#f3d9c0', place: 'middle', size: 0.2,
  },
  {
    id: 'love-story', group: 'elegant', name: 'Love story', hint: 'Hearts that open to the next picture', look: 'rose', pace: 2.4, stage: 'full',
    cuts: ['heart', 'fade'], arrive: 18, moves: ['in', 'out'], flashEvery: 0, extras: ['hearts'],
    title: 'rise', titleBack: 'shade', font: SCRIPT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ff6f8f', size: 0.2, place: 'middle',
  },
  {
    id: 'golden-hour', group: 'elegant', name: 'Golden hour', hint: 'Warm sunlight and slow doors', look: 'gold', pace: 2.6, stage: 'full',
    cuts: ['doors', 'fade', 'iris'], arrive: 18, moves: ['in', 'right', 'out', 'left'], flashEvery: 0, extras: ['burn', 'sparkles'],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'italic', textColor: '#ffe9b8', accent: '#ffc65c', spacing: 4, size: 0.13, place: 'middle',
  },
  {
    id: 'jewel', group: 'elegant', name: 'Jewel', hint: 'Diamond openings that glitter', look: 'studio', pace: 2.2, stage: 'full',
    cuts: ['diamond', 'fade'], arrive: 16, moves: ['in', 'out'], flashEvery: 0, extras: ['sparkles', 'line'],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#e2b955', accent: '#e8c25a', capitals: true, spacing: 22, textGradient: GOLD_TEXT, size: 0.09, place: 'middle',
  },
  {
    id: 'gallery', group: 'elegant', name: 'Gallery', hint: 'A walk along framed pictures', look: 'none', pace: 2.4, stage: 'wall',
    cuts: ['pushLeft'], arrive: 20, moves: ['in'], flashEvery: 0, extras: [],
    title: 'words', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#d9c7a0', ground: ['#5c5a55', '#2b2a28'], card: { edge: 0.03, edgeColor: '#f6f1e7' },
  },
  {
    id: 'editorial', group: 'elegant', name: 'Editorial', hint: 'A dark page, numbers, sharp type', look: 'studio', pace: 2.2, stage: 'float',
    cuts: ['pushUp', 'pushLeft', 'pushDown', 'pushRight'], arrive: 15, moves: ['in'], flashEvery: 0, extras: ['counter'],
    title: 'words', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff4b2b', ground: ['#2d2b2a', '#131211'], card: { radius: 0 }, size: 0.12,
  },
  {
    id: 'perfume', group: 'elegant', name: 'Perfume', hint: 'Dark, glossy and slow', look: 'moody', pace: 2.8, stage: 'float',
    cuts: ['pop', 'fade'], arrive: 20, moves: ['in'], flashEvery: 0, extras: ['flare'],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#f5dfbe', accent: '#d99b4a', capitals: true, spacing: 26, ground: ['#3a2415', '#080503'], card: { radius: 0.03, edge: 0.002, edgeColor: '#d9a45e' }, size: 0.085,
  },
  {
    id: 'vhs', group: 'retro', name: 'Home video', hint: 'A tape from the eighties', look: 'faded', pace: 1.8, stage: 'full',
    cuts: ['glitch', 'hard', 'fade'], arrive: 10, moves: ['in', 'left', 'punch', 'right'], flashEvery: 0, extras: ['tape'],
    title: 'type', titleBack: 'shade', font: MONO, fontStyle: 'bold', textColor: '#ffffff', accent: '#3f6bff', colourSplit: true,
  },
  {
    id: 'film-strip', group: 'retro', name: 'Film strip', hint: 'The reel runs from picture to picture', look: 'film', pace: 1.9, stage: 'film',
    cuts: ['pushUp'], arrive: 15, moves: ['in'], flashEvery: 0, extras: [],
    title: 'type', titleBack: 'shade', font: BOOK, fontStyle: 'bold', textColor: '#fff1d0', accent: '#ffb347', ground: ['#3a2415', '#120a05'],
  },
  {
    id: 'scrapbook', group: 'retro', name: 'Scrapbook', hint: 'Prints strewn over a wooden table', look: 'faded', pace: 2.0, stage: 'table',
    cuts: ['pushUp'], arrive: 18, moves: ['in'], flashEvery: 0, extras: [],
    title: 'marker', titleBack: 'shade', font: HAND, fontStyle: 'normal', textColor: '#ffffff', accent: '#d98a3d', ground: ['#8a6240', '#3a2414'],
  },
  {
    id: 'seventies', group: 'retro', name: 'Seventies', hint: 'Sunset stripes and round shapes', look: 'gold', pace: 1.7, stage: 'poster',
    cuts: ['pushLeft'], arrive: 14, moves: ['in'], flashEvery: 0, extras: [],
    title: 'swing', titleBack: 'none', font: HEAVY, fontStyle: 'bold', textColor: '#fff3d6', accent: '#5b2333', blocks: ['#e4572e', '#f3a712', '#a8322d', '#29655e'], card: { radius: 0.16, edge: 0.012, edgeColor: '#fff3d6', tilt: 3 },
  },
  {
    id: 'super-eight', group: 'retro', name: 'Super 8', hint: 'Grain, burns and a shaky hand', look: 'film', pace: 1.5, stage: 'full',
    cuts: ['hard', 'fade'], arrive: 8, moves: ['shake', 'sway', 'shake', 'in'], flashEvery: 4, extras: ['burn'],
    title: 'type', titleBack: 'shade', font: MONO, fontStyle: 'bold', textColor: '#ffeec4', accent: '#ff9f45',
  },
  {
    id: 'y2k', group: 'retro', name: 'Y2K', hint: 'Chrome blue, stars and pop-ups', look: 'cool', pace: 1.2, stage: 'float',
    cuts: ['pop', 'flip', 'pop', 'pushLeft'], arrive: 12, moves: ['in'], flashEvery: 0, extras: ['sparkles', 'shapes'],
    title: 'pop', titleBack: 'none', font: HEAVY, fontStyle: 'bold', textColor: '#ffffff', accent: '#66e0ff', capitals: true, ground: ['#6f8cff', '#1a1466'], card: { radius: 0.04, edge: 0.014, edgeColor: '#dff3ff', tilt: 5 },
  },
  {
    id: 'company', group: 'business', name: 'Company', hint: 'Clear cards on deep blue', look: 'studio', pace: 2.4, stage: 'float',
    cuts: ['pushLeft', 'pushUp'], arrive: 15, moves: ['in'], flashEvery: 0, extras: ['dots'],
    title: 'words', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#4da3ff', align: 'left', rule: true, ground: ['#17396b', '#071426'], card: { radius: 0.05 },
  },
  {
    id: 'real-estate', group: 'business', name: 'Property tour', hint: 'Smooth doors from room to room', look: 'airy', pace: 2.4, stage: 'full',
    cuts: ['doors', 'whipLeft', 'doors', 'whipRight'], arrive: 16, moves: ['left', 'in', 'right', 'out'], flashEvery: 0, extras: ['counter'],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#0f6b5c', size: 0.1,
  },
  {
    id: 'start-up', group: 'business', name: 'Start-up', hint: 'Cards that turn over, bright and light', look: 'none', pace: 1.9, stage: 'float',
    cuts: ['flip', 'pop'], arrive: 16, moves: ['in'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#6c5cff', ground: ['#ffffff', '#cfd8ff'], card: { radius: 0.1 },
  },
  {
    id: 'portfolio', group: 'business', name: 'Portfolio', hint: 'A tidy wall seen from close and afar', look: 'none', pace: 2.0, stage: 'wall',
    cuts: ['pushLeft'], arrive: 18, moves: ['in'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#111111', accent: '#f5f5f0', ground: ['#2d2f33', '#141517'], card: { edge: 0, edgeColor: '#2d2f33' },
  },
  {
    id: 'news', group: 'business', name: 'Headline', hint: 'Wipes and a strong band for the title', look: 'studio', pace: 1.9, stage: 'full',
    cuts: ['wipe', 'pushLeft'], arrive: 14, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: [],
    title: 'slab', titleBack: 'none', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#c1121f', capitals: true,
  },
  {
    id: 'sale', group: 'business', name: 'Big sale', hint: 'Loud colour and words that repeat', look: 'vivid', pace: 1.2, stage: 'poster',
    cuts: ['pushLeft'], arrive: 12, moves: ['in'], flashEvery: 0, extras: ['ticker'],
    title: 'echo', titleBack: 'none', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ffe600', capitals: true, place: 'middle', blocks: ['#e60023', '#ffcf00', '#111111'], card: { radius: 0.05, tilt: 5 },
  },
  {
    id: 'birthday', group: 'moments', name: 'Birthday', hint: 'Bouncing cards and confetti', look: 'vivid', pace: 1.5, stage: 'float',
    cuts: ['pop', 'pushUp', 'flip', 'pushLeft'], arrive: 13, moves: ['in'], flashEvery: 0, extras: ['confetti'],
    title: 'drop', titleBack: 'shade', font: HEAVY, fontStyle: 'bold', textColor: '#ffffff', accent: '#ff5ca8', ground: ['#ffd86b', '#ff6fae'], card: { radius: 0.09, edge: 0.014, tilt: 4 },
  },
  {
    id: 'graduation', group: 'moments', name: 'Graduation', hint: 'Gold sparkle and proud wipes', look: 'gold', pace: 1.9, stage: 'full',
    cuts: ['wipe', 'iris', 'wipe', 'doors'], arrive: 15, moves: ['in', 'punch', 'out'], flashEvery: 0, extras: ['sparkles', 'confetti'],
    title: 'letters', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#ffffff', accent: '#d9a93f', capitals: true, spacing: 4,
  },
  {
    id: 'baby', group: 'moments', name: 'Little one', hint: 'Pastel cards with floating hearts', look: 'airy', pace: 2.4, stage: 'deck',
    cuts: ['pushLeft'], arrive: 17, moves: ['in'], flashEvery: 0, extras: ['hearts'],
    title: 'swing', titleBack: 'shade', font: SCRIPT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ff9db0', ground: ['#ffe6ec', '#b9dcf5'], card: { radius: 0.12, edge: 0.012 },
  },
  {
    id: 'winter', group: 'moments', name: 'Winter', hint: 'Snow over cool, quiet pictures', look: 'cool', pace: 2.6, stage: 'full',
    cuts: ['fade', 'iris'], arrive: 18, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['snow'],
    title: 'words', titleBack: 'shade', font: BOOK, fontStyle: 'italic', textColor: '#ffffff', accent: '#cfe8ff', size: 0.15, place: 'middle',
  },
  {
    id: 'faith', group: 'moments', name: 'Faith', hint: 'Rays of light and calm words', look: 'gold', pace: 3.0, stage: 'full',
    cuts: ['fade', 'doors'], arrive: 22, moves: ['in', 'out'], flashEvery: 0, extras: ['flare', 'embers'],
    title: 'words', titleBack: 'shade', font: DIDONE, fontStyle: 'bold', textColor: '#fff6df', accent: '#ffd98a', place: 'middle', size: 0.12,
  },
  {
    id: 'retro-tv', group: 'retro', name: 'Old television', hint: 'Zap through channels on a wooden TV', look: 'film', pace: 1.7, stage: 'device',
    cuts: ['hard'], arrive: 2, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'tv', wall: 'brick', floor: 'wood' },
    title: 'type', titleBack: 'shade', font: MONO, fontStyle: 'bold', textColor: '#ffe9b0', accent: '#ffb347',
  },
  {
    id: 'in-your-hand', group: 'social', name: 'In your hand', hint: 'Swiped on a phone that turns in 3D', look: 'none', pace: 1.7, stage: 'device',
    cuts: ['pushUp'], arrive: 11, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'phone' }, ground: ['#6a5cff', '#130b3a'],
    title: 'pop', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#9f93ff',
  },
  {
    id: 'on-screen', group: 'business', name: 'Laptop launch', hint: 'Your work on a laptop that turns', look: 'none', pace: 2.2, stage: 'device',
    cuts: ['pushLeft'], arrive: 13, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'laptop' }, ground: ['#f7f4ee', '#c9c2b4'],
    title: 'rise', titleBack: 'card', font: SANS, fontStyle: 'bold', textColor: '#17150f', accent: '#ffffff',
  },
  {
    id: 'billboard', group: 'business', name: 'Billboard', hint: 'As large as a poster over the city', look: 'vivid', pace: 2.0, stage: 'device',
    cuts: ['pushLeft'], arrive: 13, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'billboard' }, ground: ['#f08a4b', '#23274f'],
    title: 'stamp', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ffb347', capitals: true, spacing: 3,
  },
  {
    id: 'museum', group: 'elegant', name: 'Museum', hint: 'One golden frame, one picture after another', look: 'portrait', pace: 2.8, stage: 'device',
    cuts: ['fade'], arrive: 18, moves: ['in'], flashEvery: 0, extras: ['flare'], scene: { id: 'frame' }, ground: ['#5b1f24', '#17070a'],
    title: 'words', titleBack: 'shade', font: DIDONE, fontStyle: 'normal', textColor: '#f3dfae', accent: '#d9b95b',
  },
  {
    id: 'front-page', group: 'retro', name: 'Front page', hint: 'Newspapers spin in with your pictures', look: 'bw', pace: 2.2, stage: 'press',
    cuts: ['spin'], arrive: 18, moves: ['in'], flashEvery: 0, extras: [],
    title: 'type', titleBack: 'card', font: MONO, fontStyle: 'bold', textColor: '#1d1a16', accent: '#f4ecd8',
  },
  {
    id: 'up-in-flames', group: 'action', name: 'Up in flames', hint: 'Each picture burns away to the next', look: 'moody', pace: 1.9, stage: 'burning',
    cuts: ['pushUp'], arrive: 22, moves: ['in'], flashEvery: 0, extras: ['embers'],
    title: 'stamp', titleBack: 'shade', font: TIGHT, fontStyle: 'normal', textColor: '#ffd27a', accent: '#ff6a14', capitals: true, spacing: 3,
  },
  {
    id: 'too-hot', group: 'action', name: 'Too hot', hint: 'Living flames under fast pictures', look: 'moody', pace: 1.1, stage: 'full',
    cuts: ['zoom', 'whipLeft', 'warp', 'whipUp'], arrive: 8, moves: ['punch', 'in', 'shake'], flashEvery: 5, extras: ['flames', 'embers'],
    title: 'scatter', titleBack: 'none', font: TIGHT, fontStyle: 'normal', textColor: '#ffffff', accent: '#ff6a14', capitals: true, spacing: 2, place: 'middle',
  },
  {
    id: 'deep-space', group: 'social', name: '3D cards', hint: 'Cards that turn in real depth', look: 'none', pace: 1.6, stage: 'space',
    cuts: ['pushLeft'], arrive: 13, moves: ['in'], flashEvery: 0, extras: [],
    title: 'pop', titleBack: 'shade', font: SANS, fontStyle: 'bold', textColor: '#ffffff', accent: '#ffffff', card: { radius: 0.07, edge: 0.004 },
  },
  {
    id: 'neon-club', group: 'action', name: 'Neon club', hint: 'Glowing cards in front of dark brick', look: 'night', pace: 1.3, stage: 'float',
    cuts: ['flip', 'pushLeft', 'pop', 'pushUp'], arrive: 11, moves: ['punch'], flashEvery: 0, extras: ['ticker'], scene: { id: 'frame', wall: 'brick' },
    title: 'flicker', titleBack: 'shade', font: SCRIPT, fontStyle: 'bold', textColor: '#ff7ae0', accent: '#ff2fc8', card: { radius: 0.05, edge: 0.009, edgeColor: '#ff5cd6', glow: '#ff2fc8' },
  },
  {
    id: 'pin-board', group: 'moments', name: 'Pin board', hint: 'Prints on cork, one after another', look: 'airy', pace: 1.9, stage: 'table',
    cuts: ['pushLeft'], arrive: 17, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'frame', wall: 'cork' },
    title: 'marker', titleBack: 'card', font: HAND, fontStyle: 'bold', textColor: '#2d2016', accent: '#ffe27a',
  },
  {
    id: 'marble', group: 'elegant', name: 'Marble', hint: 'Gold-edged cards on white marble', look: 'portrait', pace: 2.6, stage: 'float',
    cuts: ['pushUp', 'flip', 'pushLeft'], arrive: 17, moves: ['in'], flashEvery: 0, extras: [], scene: { id: 'frame', wall: 'marble' },
    title: 'letters', titleBack: 'card', font: DIDONE, fontStyle: 'normal', textColor: '#3a2f18', accent: '#ffffff', spacing: 3, card: { radius: 0.02, edge: 0.007, edgeColor: '#c9a24c', tilt: 0 },
  },
] as const satisfies readonly EditStyle[]
export type EditStyleId = (typeof EDIT_STYLES)[number]['id']

export const editStyle = (id: EditStyleId): EditStyle => EDIT_STYLES.find((style) => style.id === id)!
