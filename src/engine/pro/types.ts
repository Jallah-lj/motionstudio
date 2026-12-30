import type { Project } from '../types'

export const TEMPLATE_CATEGORIES = [
  { id: 'social', label: 'Social' },
  { id: 'business', label: 'Business' },
  { id: 'products', label: 'Products' },
  { id: 'logos', label: 'Logos' },
  { id: 'intros', label: 'Intros & endings' },
  { id: 'type', label: 'Titles & words' },
  { id: 'depth', label: '3D & cinema' },
  { id: 'tech', label: 'Technology' },
  { id: 'learn', label: 'Learning' },
  { id: 'abstract', label: 'Abstract' },
  { id: 'screens', label: 'Retro & frames' },
  { id: 'print', label: 'Paper & print' },
  { id: 'fire', label: 'Fire & light' },
  { id: 'days', label: 'Big days' },
] as const
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]['id']

/** Pictures that fill the photo spots of a preview. */
export type SampleId = 'model' | 'ocean' | 'city' | 'lake' | 'villa' | 'aurora' | 'wedding' | 'concert' | 'surf' | 'perfume' | 'serum' | 'collection' | 'cream' | 'burger' | 'cake' | 'boxer' | 'hair' | 'watch' | 'desert'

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
