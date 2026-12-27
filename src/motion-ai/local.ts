import { outsideCanvas } from '../engine/geometry'
import { gapsBetweenClips } from '../engine/ripple-operations'
import type { Edit, Plan } from './contract'
import type { Scope } from './edits'

const colours: Record<string, string> = {
  gold: '#e8c25a', golden: '#e8c25a', white: '#ffffff', black: '#000000', red: '#ef4444',
  navy: '#101d36', blue: '#3975ed', green: '#22b477', teal: '#15b8a6', pink: '#f472b6',
  yellow: '#facc15', purple: '#a77afb', orange: '#fb923c', cream: '#fff3dd', silver: '#c0c6ce',
}

function review(scope: Scope): string {
  const { scene, project, ids, audio } = scope
  const layers = scene.layers.filter(l => l.visible && (!ids.length || ids.includes(l.id)))
  const notes: string[] = []
  if (audio) {
    const clip = scene.audio.find(c => c.id === audio)
    return clip ? 'This clip is ' + (clip.muted ? 'muted' : 'at ' + Math.round(clip.volume * 100) + '% volume') +
      '. If it sits under dialogue, try 25% and play both together.' : 'Select a sound in the timeline.'
  }
  if (layers.some(l => l.locked)) notes.push('Locked layers will stay untouched.')
  if (layers.some(l => !l.enter && !l.exit && !Object.keys(l.animation.tracks).length && outsideCanvas(l, project)))
    notes.push('A layer is outside the canvas. Select it and try “Center it”.')
  if (layers.some(l => l.type === 'text' && l.fontSize < project.width * 0.023))
    notes.push('Small type may be hard to read on a phone. Try increasing the text size.')
  if (layers.some(l => l.type === 'text' && !l.gradient && l.fill.toLowerCase() === scene.background.toLowerCase()))
    notes.push('Some text matches the scene background. Check its contrast wherever it appears.')
  if (!ids.length && layers.some(l => l.type === 'video') && gapsBetweenClips(scene, project).length)
    notes.push('There are gaps between clips. Review the cuts for unintentional blank frames.')
  if (notes.length) return notes.join('\n\n')
  if (!layers.length) return 'Add a title, photo or video to the canvas, then select it to get editing suggestions.'
  if (layers.some(l => l.type === 'text')) return 'For a restrained title, try a serif font with a gentle rise. Check how long the full title stays readable before the next cut.'
  if (layers.some(l => l.type === 'video' || l.type === 'image')) return 'Compare the cinematic and golden hour looks. Check skin tones and bright areas before applying either.'
  return 'Try a short fade in for a quieter entrance, or a pop to draw attention. Select a layer to preview either.'
}

export function localPlan(prompt: string, scope: Scope): Plan {
  const text = prompt.trim()
  const reply = (message: string) => ({ message, edits: [] })
  if (/^(review|suggest|analyse|analyze|check|what (can|should|could))\b/i.test(text)) return reply(review(scope))
  if (/^(how|what|why|where|help)\b/i.test(text)) {
    if (/volume|sound|audio/i.test(text)) return reply('Select a sound or video in the timeline and type “Set volume to 40%”. Play the proposed change before applying it.')
    if (/animat|motion|fade/i.test(text)) return reply('Select a layer and ask for “Fade in”, “Rise up” or “Pop in”. Play the preview to see the entrance. Applied animations become editable keyframes.')
    return reply('Select a layer or audio clip and describe a change. Try “Make it gold”, “Opacity 70%” or “Set text to Hello”. Compare Before and After, then apply or discard.')
  }
  if (/\b(don't|do not|without|except|remove|delete|not|never)\b/i.test(text))
    return reply('Please describe just the changes you want. Local commands support styling, motion, placement and volume.')
  const edits: Edit[] = []
  const add = (action: Edit['action'], value: string) => edits.push({ action, value })
  const replacement = text.match(/^(?:(?:change|replace|set|rewrite|update)\s+(?:the\s+)?(?:title|text|heading|wording)\s*(?:to|with|:)|(?:make it |it should )?(?:say|read))\s+(.+)$/is)
  if (replacement) return { message: 'Review the new wording.', edits: [{ action: 'text', value: replacement[1].replace(/^["“](.*)["”]$/s, '$1') }] }

  const selected = scope.scene.layers.filter(l => scope.ids.includes(l.id))
  const media = selected.some(l => l.type === 'video' || l.type === 'image')
  const tone = text.toLowerCase()
  const elegant = /\b(elegant|luxury|luxurious|classy|premium)\b/.test(tone)
  const named = tone.match(/#[a-f0-9]{6}\b|\b(gold|golden|white|black|red|navy|blue|green|teal|pink|yellow|purple|orange|cream|silver)\b/)?.[0]
  if (named && /\b(background|backdrop)\b/.test(tone)) add('background', colours[named] ?? named)
  else if (named && !media) add('colour', colours[named] ?? named)
  if (/modern|sans/.test(tone)) add('font', 'modern')
  else if (/display font|impact/.test(tone)) add('font', 'display')
  else if (elegant || /serif|georgia/.test(tone)) add('font', 'serif')
  if (/\bbold\b/.test(tone)) add('style', /italic/.test(tone) ? 'italic bold' : 'bold')
  else if (/italic/.test(tone)) add('style', 'italic')
  const size = tone.match(/(?:size(?: to)?\s+|^)(\d{1,4})\s*(?:px)?\b|\b(\d{1,4})\s*px\b/)
  if (size) add('size', size[1] ?? size[2])
  else if (/\b(larger|bigger|enlarge|increase (?:the )?(?:text|font))\b/.test(tone)) add('size', 'larger')
  else if (/\b(smaller|shrink|reduce (?:the )?(?:text|font))\b/.test(tone)) add('size', 'smaller')
  const position = tone.match(/\b(center|centre|top|bottom|left|right|middle)\b/)?.[1]
  if (position) add('position', /centre|middle/.test(position) ? 'center' : position)
  const opacity = tone.match(/opacity(?: to| of)?\s*(\d+)|(\d+)%?\s*(?:opacity|opaque)/)
  if (opacity) add('opacity', opacity[1] ?? opacity[2])
  const volume = tone.match(/(?:volume|music|sound|audio)(?: to| at)?\s*(\d+)|(\d+)%?\s*volume/)
  if (volume) add('volume', volume[1] ?? volume[2])
  else if (/\bmute\b/.test(tone)) add('volume', '0')
  if (/\btypewriter\b/.test(tone)) add('motion', 'typewriter')
  else if (/\bpop\b/.test(tone)) add('motion', 'pop')
  else if (/zoom in/.test(tone)) add('motion', 'zoomIn')
  else if (/fade in|fade-in|fade slowly|fade smoothly/.test(tone)) add('motion', 'fadeIn')
  else if (/rise|animat|motion|float up/.test(tone)) add('motion', 'rise')
  if (/black (and|&) white|monochrome/.test(tone)) add('look', 'bw')
  else if (/cinema|movie/.test(tone)) add('look', 'cinematic')
  else if (/golden hour|warm/.test(tone) || (media && named === 'gold')) add('look', 'gold')
  else if (/bright|airy/.test(tone)) add('look', 'airy')
  else if (/noir/.test(tone)) add('look', 'noir')
  if (!edits.length) return reply('I couldn’t match that local command. Try “Fade in”, “Make it gold” or “Review my scene”.')
  return { message: 'Compare the changes on your canvas.', edits }
}
