import { clamp } from '../utils/math'
import { animate } from './edit-parts'
import { CLEAN, rect, words } from './pro/parts'
import type { Layer, Project } from './types'

/** Rolling credits from plain lines: “Director: Ama Mensah”, a heading by itself, or an empty line. */

export interface CreditLine {
  role: string
  name: string
}

export function readCredits(text: string): CreditLine[] {
  return text.split(/\r?\n/).map((line) => {
    const [, role, name] = /^([^:]{1,60}):\s*(.+)$/.exec(line.trim()) ?? []
    return role ? { role: role.trim(), name: name.trim() } : { role: '', name: line.trim() }
  })
}

const LAYER_NAME = 'Credits'
export const isCredits = (layer: Layer) => layer.name.startsWith(LAYER_NAME)

/** Seconds that leave time to read: about one line and a half each second. */
export const rollSeconds = (lines: number): number => clamp(Math.round(6 + lines * 0.75), 8, 180)

export function creditRoll(text: string, { width, height, fps }: Pick<Project, 'width' | 'height' | 'fps'>, from: number, to: number): Layer[] {
  const lines = readCredits(text.trim())
  const size = Math.round(Math.min(width * 0.034, height * 0.044))
  const lineHeight = 1.7
  const gap = width * 0.02
  const tall = Math.ceil(lines.length * size * lineHeight)
  const spec = { fontFamily: CLEAN, lineHeight, inFrame: from, outFrame: to }
  const roll = (layer: Layer): Layer => animate(layer, { y: [[from, height * 1.02, 'linear'], [to - Math.round(fps * 0.5), -tall - height * 0.02]] })
  const column = (name: string, pick: (line: CreditLine) => string, x: number, wide: number, more: object) => {
    const content = lines.map(pick)
    // A column of nothing but empty lines has nothing to roll.
    return content.some((line) => line !== '') ? [roll(words(`${LAYER_NAME}: ${name}`, x, 0, wide, size, content.map((line) => line || ' ').join('\n'), { ...spec, ...more }))] : []
  }
  const half = width / 2 - gap - width * 0.04
  return [
    { ...rect(`${LAYER_NAME}: black`, -1, -1, width + 2, height + 2, '#000000'), inFrame: from, outFrame: to },
    ...column('roles', ({ role }) => role, width * 0.04, half, { align: 'right', fill: '#b9b3a4' }),
    ...column('names', ({ role, name }) => (role ? name : ''), width / 2 + gap, half, { align: 'left', fill: '#ffffff', fontStyle: 'bold' }),
    ...column('headings', ({ role, name }) => (role ? '' : name), width * 0.04, width * 0.92, { align: 'center', fill: '#e0be5c', fontStyle: 'bold' }),
  ]
}
