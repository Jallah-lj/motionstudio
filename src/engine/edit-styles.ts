import type { LOOKS } from './layer-looks'
import type { Gradient, TextLayer } from './types'

/** How a picture arrives. It lands on the beat, so the movement begins a little before it. */
export type Cut = 'hard' | 'fade' | 'pushLeft' | 'pushRight' | 'pushUp' | 'pushDown' | 'zoom' | 'spin'
/** What a picture does while it is shown. */
export type Move = 'in' | 'out' | 'left' | 'right' | 'punch' | 'shake'

export interface EditStyle {
  id: string
  name: string
  hint: string
  look: (typeof LOOKS)[number]['id']
  /** Seconds a picture is usually shown. */
  pace: number
  /** `full` fills the canvas, `framed` has gold frames, `prints` pile up on a table, `magazine` lays out two at a time. */
  stage: 'full' | 'framed' | 'prints' | 'magazine'
  /** Taken in turn. */
  cuts: readonly Cut[]
  /** Frames a picture needs to arrive. */
  arrive: number
  moves: readonly Move[]
  /** A white flash on every so many cuts; 0 for none. */
  flashEvery: number
  /** What lies over the pictures. */
  extras: readonly ('confetti' | 'bars' | 'leaks' | 'bokeh' | 'streaks')[]
  title: 'rise' | 'stamp' | 'slide' | 'type'
  /** What makes the title readable. */
  titleBack: 'shade' | 'card'
  font: string
  fontStyle: TextLayer['fontStyle']
  textColor: string
  textGradient?: Gradient
  accent: string
}

const GOLD_TEXT: Gradient = { type: 'linear', angle: 25, color: '#fdf0c4', startOpacity: 1, endOpacity: 1 }

export const EDIT_STYLES = [
  {
    id: 'celebration', name: 'Celebration', hint: 'Gold titles, confetti and flashes', look: 'gold', pace: 1.6, stage: 'full',
    cuts: ['zoom', 'pushLeft', 'zoom', 'pushUp', 'spin'], arrive: 9, moves: ['punch', 'in', 'punch', 'out'], flashEvery: 4, extras: ['confetti'],
    title: 'stamp', titleBack: 'shade', font: 'Georgia, Times New Roman, serif', fontStyle: 'bold', textColor: '#d9a93f', textGradient: GOLD_TEXT, accent: '#e8c25a',
  },
  {
    id: 'luxury', name: 'Luxury', hint: 'Gold frames gliding on black', look: 'none', pace: 2.4, stage: 'framed',
    cuts: ['pushUp', 'pushLeft', 'pushDown', 'pushRight'], arrive: 16, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'rise', titleBack: 'shade', font: 'Didot, Bodoni MT, Georgia, serif', fontStyle: 'normal', textColor: '#d9a93f', textGradient: GOLD_TEXT, accent: '#d9b95b',
  },
  {
    id: 'cinematic', name: 'Cinematic', hint: 'Film bars, light leaks, slow moves', look: 'cinematic', pace: 3, stage: 'full',
    cuts: ['fade'], arrive: 16, moves: ['in', 'left', 'out', 'right'], flashEvery: 0, extras: ['leaks', 'bars'],
    title: 'rise', titleBack: 'shade', font: 'Garamond, EB Garamond, Georgia, serif', fontStyle: 'normal', textColor: '#ffffff', accent: '#ff9a4a',
  },
  {
    id: 'energetic', name: 'Energetic', hint: 'Spins, whips and colour streaks', look: 'vivid', pace: 0.8, stage: 'full',
    cuts: ['pushLeft', 'zoom', 'spin', 'pushUp', 'hard', 'pushRight', 'zoom', 'pushDown'], arrive: 6, moves: ['shake', 'punch', 'punch', 'shake'], flashEvery: 6, extras: ['streaks'],
    title: 'stamp', titleBack: 'shade', font: 'Impact, Futura-CondensedExtraBold, Haettenschweiler, Arial Narrow, sans-serif', fontStyle: 'normal', textColor: '#ffe94a', accent: '#ff2e63',
  },
  {
    id: 'memories', name: 'Memories', hint: 'Printed photos dropping on a table', look: 'faded', pace: 1.6, stage: 'prints',
    cuts: ['zoom'], arrive: 9, moves: ['in'], flashEvery: 0, extras: [],
    title: 'type', titleBack: 'card', font: 'Segoe Print, Bradley Hand, Comic Sans MS, cursive', fontStyle: 'normal', textColor: '#3b2a1a', accent: '#fbf7ee',
  },
  {
    id: 'magazine', name: 'Magazine', hint: 'Pages with two photos sliding in', look: 'none', pace: 2.4, stage: 'magazine',
    cuts: ['pushLeft', 'pushRight'], arrive: 14, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'slide', titleBack: 'card', font: 'Didot, Bodoni MT, Georgia, serif', fontStyle: 'bold', textColor: '#17120a', accent: '#f1ebdf',
  },
  {
    id: 'dreamy', name: 'Dreamy', hint: 'Soft glow and floating lights', look: 'faded', pace: 2.8, stage: 'full',
    cuts: ['fade'], arrive: 22, moves: ['in', 'right', 'out', 'left'], flashEvery: 0, extras: ['bokeh'],
    title: 'rise', titleBack: 'shade', font: 'Snell Roundhand, Segoe Script, Brush Script MT, cursive', fontStyle: 'normal', textColor: '#fff6ea', accent: '#ffd9a8',
  },
  {
    id: 'clean', name: 'Clean', hint: 'Smooth slides, for business', look: 'none', pace: 2.2, stage: 'full',
    cuts: ['pushLeft', 'pushUp'], arrive: 14, moves: ['in', 'out'], flashEvery: 0, extras: [],
    title: 'slide', titleBack: 'card', font: 'Inter, Segoe UI, Helvetica Neue, sans-serif', fontStyle: 'bold', textColor: '#17120a', accent: '#ffffff',
  },
] as const satisfies readonly EditStyle[]
export type EditStyleId = (typeof EDIT_STYLES)[number]['id']

export const editStyle = (id: EditStyleId): EditStyle => EDIT_STYLES.find((style) => style.id === id)!
