import type { LibraryTab } from '../../stores/editor-store'
import { Icons } from '../icons'

/** What can be added to a video, by kind. The tools on the left and the library on phones both follow this list. */
export const LIBRARY_GROUPS = [
  { id: 'media', name: 'Media', title: 'Everything you brought into this project', icon: Icons.Media, tabs: [{ id: 'media', name: 'Media' }] },
  { id: 'audio', name: 'Audio', title: 'Music, sound effects and voice recordings', icon: Icons.Music, tabs: [{ id: 'music', name: 'Music' }, { id: 'effects', name: 'Sound effects' }, { id: 'voice', name: 'Voice' }] },
  { id: 'text', name: 'Text', title: 'Text styles and automatic captions', icon: Icons.TextStyles, tabs: [{ id: 'text', name: 'Styles' }, { id: 'titles', name: 'Titles' }, { id: 'captions', name: 'Captions' }] },
  { id: 'elements', name: 'Elements', title: 'Shapes, arrows, bubbles and stickers', icon: Icons.Shapes, tabs: [{ id: 'shapes', name: 'Shapes' }, { id: 'graphics', name: 'Motion' }, { id: 'stickers', name: 'Emoji' }] },
  { id: 'effects', name: 'Effects', title: 'Film, glitch, light and glass looks, and overlays such as snow', icon: Icons.Sparkles, tabs: [{ id: 'pro-effects', name: 'Effects' }, { id: 'decor', name: 'Overlays' }] },
  { id: 'transitions', name: 'Transitions', title: 'How clips follow one another, and how anything arrives and leaves', icon: Icons.Transition, tabs: [{ id: 'transitions', name: 'Transitions' }] },
  { id: 'production', name: 'Production', title: 'Plan, mix and deliver a whole film', icon: Icons.Production, tabs: [{ id: 'shots', name: 'Plan' }, { id: 'finish', name: 'Finish' }] },
  { id: 'brand', name: 'Brand', title: 'Your logo, colours and fonts', icon: Icons.Brand, tabs: [{ id: 'brand', name: 'Brand' }] },
] as const satisfies readonly { id: string; name: string; title: string; icon: unknown; tabs: readonly { id: LibraryTab; name: string }[] }[]

/** Text and elements have a button of their own on phones, so the Library leaves them out there. */
export const hasOwnPhoneButton = (tab: LibraryTab) => ['text', 'elements'].includes(groupOf(tab).id)

export const groupOf = (tab: LibraryTab) => LIBRARY_GROUPS.find(({ tabs }) => tabs.some(({ id }) => id === tab)) ?? LIBRARY_GROUPS[0]
