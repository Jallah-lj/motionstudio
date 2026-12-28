import { birthday, churchEvent, graduation, shopPromo, wedding } from './event-templates'
import { BUSINESS } from './pro/business'
import { DAYS } from './pro/days'
import { FIRE } from './pro/fire'
import { PRINT } from './pro/print'
import { SCREENS } from './pro/screens'
import { TITLES } from './pro/titles'
import type { ProTemplate } from './pro/types'
import { christmas, newYear } from './season-templates'

export { TEMPLATE_CATEGORIES } from './pro/types'
export type { TemplateCategory } from './pro/types'
export type ProjectTemplate = ProTemplate

const OCCASIONS: ProTemplate[] = [
  { id: 'new-year', name: 'New Year', description: '2 photos, countdown and fireworks', category: 'days', posterFrame: 176, photos: true, create: newYear },
  { id: 'christmas', name: 'Christmas', description: '3 photos, tree of lights and snow', category: 'days', posterFrame: 60, photos: true, samples: ['aurora', 'collection', 'villa'], create: christmas },
  { id: 'birthday', name: 'Birthday', description: '3 photos, confetti and a wish', category: 'days', posterFrame: 50, photos: true, samples: ['collection', 'desert', 'lake'], create: birthday },
  { id: 'graduation', name: 'Graduation', description: '2 photos with woven bands', category: 'days', posterFrame: 60, photos: true, create: graduation },
  { id: 'wedding', name: 'Wedding', description: '2 photos, invitation and date', category: 'days', posterFrame: 80, photos: true, samples: ['lake', 'villa'], create: wedding },
  { id: 'church-event', name: 'Church event', description: '1 photo, theme, time and place', category: 'days', posterFrame: 100, photos: true, create: churchEvent },
]

export const TEMPLATES: readonly ProjectTemplate[] = [
  ...SCREENS,
  ...PRINT,
  ...FIRE,
  { id: 'shop-promo', name: 'Shop promo', description: '2 products, price and WhatsApp', category: 'business', posterFrame: 70, photos: true, samples: ['serum', 'perfume'], create: shopPromo },
  ...BUSINESS,
  ...TITLES,
  ...OCCASIONS,
  ...DAYS,
]

export const BLANK_SIZES = [
  { id: 'blank', name: 'Landscape', width: 1280, height: 720 },
  { id: 'blank-square', name: 'Square', width: 1080, height: 1080 },
  { id: 'blank-portrait', name: 'Portrait', width: 1080, height: 1920 },
] as const
