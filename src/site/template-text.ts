import type { ProjectTemplate, TemplateCategory } from '../engine/templates'

/** What people call each kind when they search for one. */
const SEARCHED: Record<TemplateCategory, string> = {
  social: 'social media video template',
  business: 'business video template',
  products: 'product video template',
  logos: 'logo animation template',
  intros: 'video intro template',
  type: 'animated text template',
  depth: '3D video template',
  tech: 'app and tech video template',
  learn: 'explainer video template',
  abstract: 'motion background template',
  screens: 'retro video template',
  print: 'paper style video template',
  fire: 'fire and light video template',
  days: 'celebration video template',
}
// Not every one of them starts or ends its video.
const OWN: Record<string, string> = { 'end-credits': 'video ending template', 'end-screen': 'video ending template', 'name-captions': 'name caption template', 'in-loving-memory': 'memorial video template', 'gold-award': '3D award video template' }

export const templateKind = ({ id, category }: Pick<ProjectTemplate, 'id' | 'category'>) => OWN[id] ?? SEARCHED[category]

export const templateTitle = (template: Pick<ProjectTemplate, 'id' | 'name' | 'category'>) => `${template.name}: free ${templateKind(template)} · MotionStudio`

export const templateSummary = ({ description, photos }: Pick<ProjectTemplate, 'description' | 'photos'>) =>
  `${description}. ${photos ? 'Add your own photos or videos, change the words' : 'Change the words and colours'} and save the video for free, with no watermark. Works in your browser.`
