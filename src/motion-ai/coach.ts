import { outsideCanvas } from '../engine/geometry'
import { gapsBetweenClips } from '../engine/ripple-operations'
import type { Edit, Plan } from './contract'
import type { Scope } from './edits'

export const question = /^(?:how|why|where|what|which|help|suggest|review|check|analyse|analyze|any (tips|ideas)|i(?:’m|'m| am) (?:new|lost|stuck)|i (?:don’t|don't|do not) know)\b/i
export const accepts = /^(?:yes(?: please)?|ok(?:ay)?|sure|go ahead|do (?:that|it)|try (?:that|it)|show me|let[’']s try it)[.!\s]*$/i

export function blocked(scope: Scope) {
  const selected = scope.scene.layers.filter(l => scope.ids.includes(l.id))
  if (!selected.length || selected.some(l => l.visible && !l.locked)) return
  return selected.every(l => l.locked)
    ? 'This one is locked, so I’ll leave it alone. Tap its padlock in Layers to unlock it, or tell me what else to work on.'
    : 'This one is hidden right now. Tap its eye in Layers to show it, or tell me what else to work on.'
}

export function firstStep(scope: Scope): string {
  if (!scope.scene.layers.length && !scope.scene.audio.length)
    return 'There’s nothing here yet. Add a photo or video below, or tell me what your title should say and I’ll make it.'
  return 'What would you like to make better? For example “the start is boring” or “the music is too loud”.'
}

function suggestion(message: string, ...edits: Edit[]): Plan {
  return { message, edits, suggest: true }
}

export function coach(scope: Scope, prompt: string): Plan {
  const { scene, project, ids, audio } = scope
  const clip = scene.audio.find(c => c.id === audio)
  const selected = scene.layers.filter(l => ids.includes(l.id))
  const item = selected.find(l => l.visible && !l.locked)
  if (/\b(?:export|download|save as (?:a )?video)\b/i.test(prompt))
    return suggestion('Choose Export at the top, then pick MP4 for a video you can share. Play it once before saving to check the sound.')
  if (/\b(?:add|insert|create)\b.*\b(?:title|text)\b/i.test(prompt))
    return suggestion('I can add it for you. I’ll put a title in the middle, and you tap it to type your own words.', { action: 'title', value: 'Your title here' })
  if (/\b(?:split|cut)\b/i.test(prompt))
    return suggestion('I can do the cutting. Tell me what to remove, like “cut the first 3 seconds”, or say how many equal clips you want.')
  const issue = blocked(scope)
  if (issue) return suggestion(issue)
  if (clip || (item?.type === 'video' && /sound|music|voice|hear|volume/i.test(prompt))) {
    const sound = clip ?? item
    if (sound && 'volume' in sound) {
      if (!clip && item?.type === 'video' && !project.videoAssets.some(a => a.id === item.assetId && a.hasSound))
        return suggestion('This video was recorded without sound. Open Library, then Music, and pick a song. I’ll help you set how loud it is.')
      if (sound.muted || !sound.volume) return suggestion('The sound is off. Let’s bring it back at half volume so you can listen first.', { action: 'volume', value: '50' })
      if (sound.volume <= 0.25 || /louder|quiet|hear/i.test(prompt))
        return suggestion('I’d turn this up a little. Play the preview and listen for the words you want people to hear.', { action: 'volume', value: String(Math.min(200, Math.round(sound.volume * 100) + 25)) })
      return suggestion('If someone is speaking over this, I’d lower the music so their words come through. Let’s try a quarter of the original volume.', { action: 'volume', value: '25' })
    }
  }
  if (!item) {
    if (/animat|move|fade/i.test(prompt)) return suggestion(firstStep(scope))
    if (scene.layers.some(l => l.type === 'video') && gapsBetweenClips(scene, project).length)
      return suggestion('There’s a blank gap between two of your clips. I’d close it so the video flows.', { action: 'closeGaps', value: 'yes' })
    return suggestion(firstStep(scope))
  }
  if (/animat|mov(e|ing)|fade|entrance/i.test(prompt))
    return suggestion('Let’s start with a fade. It makes the entrance feel softer. Press Play in the preview to see it.', { action: 'motion', value: 'fadeIn' })
  if (!item.enter && !item.exit && !Object.keys(item.animation.tracks).length && outsideCanvas(item, project))
    return suggestion('This item sits outside the picture. I can bring it back to the middle so you can see it.', { action: 'position', value: 'center' })
  if (item.type === 'text') {
    if (/another|different|something else/i.test(prompt)) return suggestion('Let’s try a clean, modern font. The simpler letters make the words easier to scan.', { action: 'font', value: 'modern' })
    if (scene.layers.length === 1 && !item.gradient && item.fill.toLowerCase() === scene.background.toLowerCase()) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(scene.background.slice(i, i + 2), 16))
      return suggestion('The letters match the background. I’d switch to a contrasting colour so the words stand out.',
        { action: 'colour', value: r * .3 + g * .59 + b * .11 > 140 ? '#171717' : '#ffffff' })
    }
    if (/read|small|clear/i.test(prompt) || item.fontSize < project.width * .03)
      return suggestion('I’d make the letters a little bigger so they’re easier to read on a phone. Check that the whole line still fits.', { action: 'size', value: 'larger' })
    if (item.enter || item.animation.tracks.y?.length || item.animation.tracks.opacity?.length)
      return suggestion('Your title already moves. I’d make the letters bigger so they’re easier to read as they appear.', { action: 'size', value: 'larger' })
    return suggestion('I’d let the words drift up gently. That draws attention to the title without a sudden jump.', { action: 'motion', value: 'rise' })
  }
  if ((item.type === 'video' || item.type === 'image') && /another|different|something else/i.test(prompt))
    return suggestion('Try a black and white version. It can draw attention to the subject by taking away distracting colours.', { action: 'look', value: 'bw' })
  if (item.type === 'video' || item.type === 'image')
    return suggestion('For a softer feel, I’d warm up the colours. Compare the two versions and see which feels more natural.', { action: 'look', value: 'gold' })
  return suggestion('I’d try a soft fade so the shape appears gradually. Play it once to see how it feels.', { action: 'motion', value: 'fadeIn' })
}

/** Only describe the changes the editor could actually preview. */
export function guide(edits: Edit[], after: boolean) {
  if (!edits.length) return 'Choose at least one change above to see a preview.'
  if (!after) return 'This is the original. Choose After to see the changes again.'
  if (edits.some(e => e.action === 'split')) return 'Tap a clip to check where it starts. The cuts are evenly spaced and keep the whole video.'
  if (edits.some(e => ['cut', 'trimStart', 'trimEnd', 'remove', 'closeGaps', 'speed', 'transition'].includes(e.action))) return 'Press Play to watch the join. Nothing is saved until you choose Apply.'
  if (edits.some(e => e.action === 'title')) return 'If it looks right, choose Apply. Then tap the title to change its words.'
  if (edits.some(e => e.action === 'volume' || e.action === 'soundFade')) return 'Press Play to hear the difference. Switch to Before and play again to compare.'
  if (edits.some(e => e.action === 'motion')) return 'Press Play to see how it moves. Choose Before to compare with the original.'
  if (edits.some(e => e.action === 'size' || e.action === 'text')) return 'Check that the words are easy to read and fit inside the picture.'
  if (edits.some(e => e.action === 'look')) return 'Switch between Before and After. Look at the bright areas and see which version you prefer.'
  return 'Choose Before to compare with the original. Uncheck any changes you don’t want.'
}
