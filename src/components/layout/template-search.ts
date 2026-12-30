import { TEMPLATE_CATEGORIES } from '../../engine/templates'
import type { ProjectTemplate } from '../../engine/templates'

export const TEMPLATE_SHAPES = [
  { id: 'tall', label: 'Tall' },
  { id: 'square', label: 'Square' },
  { id: 'wide', label: 'Wide' },
] as const
export type TemplateShape = (typeof TEMPLATE_SHAPES)[number]['id']

const shapes = new Map<string, TemplateShape>()

/** Remembered, as a template has to be put together to know its size. */
export function shapeOf(template: ProjectTemplate): TemplateShape {
  let shape = shapes.get(template.id)
  if (!shape) {
    const { width, height } = template.create()
    shape = width === height ? 'square' : width > height ? 'wide' : 'tall'
    shapes.set(template.id, shape)
  }
  return shape
}

/** What people type and what the template calls it. */
const ALSO: Record<string, string> = {
  tall: 'reel story status tiktok shorts vertical portrait instagram whatsapp',
  square: 'post feed instagram facebook',
  wide: 'youtube landscape presentation horizontal',
}

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Every word typed must be the start of a word that belongs to the template. */
export function findTemplates(templates: readonly ProjectTemplate[], query: string, shape: TemplateShape | null): ProjectTemplate[] {
  const typed = plain(query).split(/\s+/).filter(Boolean)
  return templates.filter((template) => {
    if (shape && shapeOf(template) !== shape) return false
    if (typed.length === 0) return true
    const kind = TEMPLATE_CATEGORIES.find(({ id }) => id === template.category)?.label ?? ''
    const words = plain([template.name, template.description, kind, template.id.replaceAll('-', ' '), ALSO[shapeOf(template)]].join(' ')).split(/[^\p{L}\p{N}]+/u)
    return typed.every((part) => words.some((word) => word.startsWith(part)))
  })
}
