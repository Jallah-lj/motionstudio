import type { Project } from '../types'

export const TEMPLATE_CATEGORIES = [
  { id: 'screens', label: 'Screens & frames' },
  { id: 'print', label: 'Paper & print' },
  { id: 'fire', label: 'Fire & light' },
  { id: 'business', label: 'Business' },
  { id: 'titles', label: 'Titles & social' },
  { id: 'days', label: 'Big days' },
] as const
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]['id']

/** Pictures that fill the photo spots of a preview. */
export type SampleId = 'perfume' | 'serum' | 'collection' | 'cream' | 'ocean' | 'desert' | 'lake' | 'city' | 'villa' | 'aurora'

/** Starting points for new projects. They are built from ordinary layers and keyframes, so everything is editable. */
export interface ProTemplate {
  id: string
  name: string
  description: string
  category: TemplateCategory
  /** Frame shown in the still thumbnail. */
  posterFrame: number
  /** Whether it is meant to be filled with the user's photos and videos. */
  photos?: true
  /** What the preview shows in its photo spots, in order. */
  samples?: readonly SampleId[]
  create: () => Project
}
