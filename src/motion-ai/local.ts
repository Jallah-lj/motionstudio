import { PRO_TRANSITIONS } from '../engine/pro-transitions'
import { coach, question } from './coach'
import type { Edit, Plan } from './contract'
import type { Scope } from './edits'

const colours: Record<string, string> = {
  gold: '#e8c25a', golden: '#e8c25a', white: '#ffffff', black: '#000000', red: '#ef4444',
  navy: '#101d36', blue: '#3975ed', green: '#22b477', teal: '#15b8a6', pink: '#f472b6',
  yellow: '#facc15', purple: '#a77afb', orange: '#fb923c', cream: '#fff3dd', silver: '#c0c6ce',
}

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const amount = '(\\d+(?:\\.\\d+)?|' + NUMBERS.slice(1).join('|') + ')'
const number = (word: string) => (/^\d/.test(word) ? word : String(NUMBERS.indexOf(word.toLowerCase())))
const unit = '\\s*(?:s|secs?|seconds?)\\b'
const drop = '\\b(?:remove|delete|cut|trim|take|drop|skip|lose)\\b.*'

/** Requests about time and about adding or removing things. */
function timeline(text: string, scope: Scope): Plan | null {
  const plan = (message: string, action: Edit['action'], value: string): Plan => ({ message, edits: [{ action, value }] })
  const find = (pattern: string) => new RegExp(pattern, 'i').exec(text)
  const kinds = scope.scene.layers.filter(({ id }) => scope.ids.includes(id)).map(({ type }) => type)
  if (/^(?:please |can you |could you )?(?:add|put|insert|write|create)\b.*\b(?:title|text|heading|words)\b/i.test(text)) {
    const words = /["“](.+)["”]/s.exec(text)?.[1] ?? /\b(?:saying|says|that says|called|with the words)\s+(.+)$/is.exec(text)?.[1] ?? /:\s*(.+)$/s.exec(text)?.[1]
    return plan(words ? 'I’ll put your words in the middle, big enough to read on a phone.' : 'I’ll put a title in the middle for you. Tap it afterwards to type your own words.', 'title', (words ?? 'Your title here').trim())
  }
  const between = find('\\b(?:from|between)?\\s*(\\d+(?:\\.\\d+)?)(?:' + unit + ')?\\s*(?:to|and|-|–)\\s*(\\d+(?:\\.\\d+)?)' + unit)
  if (between && find(drop)) return plan('I’ll take that part out and join the two sides, so there’s no gap.', 'cut', between[1] + '-' + between[2])
  const first = find(drop + '\\bfirst\\s+(?:' + amount + unit + '|second\\b)')
  if (first) return plan('I’ll start your video a little later, so it gets going sooner.', 'trimStart', number(first[1] ?? '1'))
  const last = find(drop + '\\blast\\s+(?:' + amount + unit + '|second\\b)')
  if (last) return plan('I’ll end it a little sooner.', 'trimEnd', number(last[1] ?? '1'))
  if (/^(?:please )?(?:remove|delete|get rid of)\s+(?:this|it|that|the|my)(?:\s+(?:selected|title|text|video|clip|photo|picture|image|sound|music|song|shape))*[.!\s]*$/i.test(text))
    return plan('I’ll take it out. You can always bring it back with Undo.', 'remove', 'yes')
  if (/\bgaps?\b|\bblank (?:part|flash|bit)/i.test(text)) return plan('I’ll pull your clips together so nothing blank shows between them.', 'closeGaps', 'yes')
  const named = PRO_TRANSITIONS.find(({ label }) => text.toLowerCase().includes(label.toLowerCase()))
  if (named && /\b(transitions?|clips?|cuts?|between)\b/i.test(text)) return plan(`I’ll put “${named.label}” on every cut.`, 'transition', named.id)
  if (/\btransitions?\b|\bcross-?fade\b|\bblend\b.*\bclips\b/i.test(text))
    return plan('I’ll let each clip melt into the next one instead of jumping.', 'transition', /slide/i.test(text) ? 'slideLeft' : /zoom/i.test(text) ? 'zoomIn' : 'crossfade')
  if (/\bfill\b.*\b(?:screen|canvas|frame|picture)\b|\bblack bars\b|\bempty (?:space|edges)\b/i.test(text)) return plan('I’ll make it fill the whole picture, with no empty edges.', 'fill', 'yes')
  if (kinds.includes('video')) {
    const times = find('\\b(\\d(?:\\.\\d+)?)\\s*(?:x|×|times)(?:\\s|$)')
    if (/\bnormal speed\b/i.test(text)) return plan('Back to the speed you filmed it at.', 'speed', '1')
    if (/\bslow(?:er|ly)?\b|\bslow[- ]?mo/i.test(text) && !/fade|animat/i.test(text)) return plan('I’ll slow it to half speed, so people can take the moment in.', 'speed', '0.5')
    if (/\bspeed\b.*\bup\b|\bfaster\b|\btoo slow\b/i.test(text) || times) return plan('I’ll speed it up so it feels livelier.', 'speed', times?.[1] ?? '1.5')
  }
  const clip = scope.scene.audio.find(({ id }) => id === scope.audio)
  const video = scope.scene.layers.find((layer) => layer.type === 'video' && scope.ids.includes(layer.id))
  if (clip && /\bfade\b/i.test(text)) return plan(/\bin\b/i.test(text) ? 'I’ll bring the music in softly.' : 'I’ll let the music fade away at the end instead of stopping suddenly.', 'soundFade', /\bin\b/i.test(text) ? 'in 2' : 'out 2')
  const volume = clip?.volume ?? (video?.type === 'video' ? video.volume : undefined)
  if (volume !== undefined && !/\d/.test(text)) {
    if (/\b(?:quieter|softer|too loud|turn\b.*\bdown|lower)\b/i.test(text)) return plan('I’ll turn it down so it sits in the background.', 'volume', String(Math.max(5, Math.round(volume * 50))))
    if (/\b(?:louder|too quiet|can.?t hear|turn\b.*\bup)\b/i.test(text)) return plan('I’ll turn it up so it’s easier to hear.', 'volume', String(Math.min(200, Math.round(volume * 150) || 100)))
  }
  return null
}

export function localPlan(prompt: string, scope: Scope): Plan {
  const text = prompt.trim()
  const reply = (message: string) => ({ message, edits: [] })
  if (question.test(text)) return coach(scope, text)
  const timed = timeline(text, scope)
  if (timed) return timed
  if (/\b(don't|do not|without|except|remove|delete|not|never)\b/i.test(text))
    return reply('I don’t want to change the wrong thing. Which part should go: the start, the end, or the whole clip?')
  const edits: Edit[] = []
  const add = (action: Edit['action'], value: string) => edits.push({ action, value })
  const replacement = text.match(/^(?:(?:change|replace|set|rewrite|update)\s+(?:the\s+)?(?:title|text|heading|wording)\s*(?:to|with|:)|(?:make it |it should )?(?:say|read))\s+(.+)$/is)
  if (replacement) return { message: 'Here are your new words. Check that they fit nicely.', edits: [{ action: 'text', value: replacement[1].replace(/^["“](.*)["”]$/s, '$1') }] }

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
  else if (/\b(larger|bigger|enlarge|easier to read|too small|increase (?:the )?(?:text|font))\b/.test(tone)) add('size', 'larger')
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
  else if (/bright|airy|too dark/.test(tone)) add('look', 'airy')
  else if (/noir/.test(tone)) add('look', 'noir')
  // Not understood is no reason to send someone away with nothing: offer the edit that would help most.
  if (!edits.length) {
    const idea = coach(scope, '')
    return idea.edits.length ? { ...idea, message: 'I’m not sure I followed, but here’s what I’d do first. ' + idea.message } : idea
  }
  return { message: 'Here’s how that looks. Switch to Before to compare.', edits }
}
