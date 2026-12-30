import { birthday, churchEvent, graduation, shopPromo, wedding } from './event-templates'
import { BUSINESS } from './pro/business'
import { DAYS } from './pro/days'
import { DEPTH } from './pro/depth'
import { FIRE } from './pro/fire'
import { PRINT } from './pro/print'
import { SCREENS } from './pro/screens'
import { STORIES } from './pro/stories'
import { TITLES } from './pro/titles'
import type { ProTemplate, TemplateCategory } from './pro/types'
import { christmas, newYear } from './season-templates'

export { TEMPLATE_CATEGORIES } from './pro/types'
export type { TemplateCategory } from './pro/types'
export type ProjectTemplate = ProTemplate

const OCCASIONS: ProTemplate[] = [
  { id: 'new-year', name: 'New Year', description: '2 photos, countdown and fireworks', category: 'days', posterFrame: 176, photos: true, samples: ['aurora', 'concert'], create: newYear },
  { id: 'christmas', name: 'Christmas', description: '3 photos, tree of lights and snow', category: 'days', posterFrame: 60, photos: true, samples: ['aurora', 'collection', 'villa'], create: christmas },
  { id: 'birthday', name: 'Birthday', description: '3 photos, confetti and a wish', category: 'days', posterFrame: 50, photos: true, samples: ['cake', 'model', 'concert'], create: birthday },
  { id: 'graduation', name: 'Graduation', description: '2 photos with woven bands', category: 'days', posterFrame: 60, photos: true, samples: ['model', 'hair'], create: graduation },
  { id: 'wedding', name: 'Wedding', description: '2 photos, invitation and date', category: 'days', posterFrame: 80, photos: true, samples: ['wedding', 'villa'], create: wedding },
  { id: 'church-event', name: 'Church event', description: '1 photo, theme, time and place', category: 'days', posterFrame: 100, photos: true, samples: ['aurora'], create: churchEvent },
]

/** Kinds that are clearer to someone who is looking for them than the file they were written in. */
const KINDS: Partial<Record<TemplateCategory, readonly string[]>> = {
  social: ['top-five', 'three-tips', 'chat-story', 'podcast-episode', 'gym-challenge', 'party-flyer', 'match-day', 'travel-route'],
  products: ['shop-promo', 'product-spotlight', 'kinetic-sale', 'fashion-lookbook', 'before-after', 'hot-sale'],
  logos: ['gold-logo', 'ember-logo'],
  intros: ['kinetic-opener', 'end-screen', 'year-in-review', 'name-captions', 'breaking-news'],
  type: ['big-quote', 'glitch-title', 'burning-title', 'storm-title'],
  depth: ['museum-frame', 'at-the-cinema', 'billboard', 'film-trailer', 'gold-award'],
  tech: ['phone-3d', 'two-phones', 'laptop-launch'],
  learn: ['online-class', 'storybook'],
}
const kindOf = new Map(Object.entries(KINDS).flatMap(([kind, ids]) => ids.map((id) => [id, kind as TemplateCategory] as const)))

export const TEMPLATES: readonly ProjectTemplate[] = [
  ...DEPTH,
  ...STORIES,
  ...SCREENS,
  ...PRINT,
  ...FIRE,
  { id: 'shop-promo', name: 'Shop promo', description: '2 products, price and WhatsApp', category: 'products' as const, posterFrame: 70, photos: true as const, samples: ['serum', 'perfume'] as const, create: shopPromo },
  ...BUSINESS,
  ...TITLES,
  ...OCCASIONS,
  ...DAYS,
].map((template) => ({ ...template, category: kindOf.get(template.id) ?? template.category }))

export const BLANK_SIZES = [
  { id: 'blank', name: 'Landscape', width: 1280, height: 720 },
  { id: 'blank-square', name: 'Square', width: 1080, height: 1080 },
  { id: 'blank-portrait', name: 'Portrait', width: 1080, height: 1920 },
] as const
