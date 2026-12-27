import { resolveLayerAtFrame } from '../engine/animation'
import { layerBounds } from '../engine/geometry'
import { applyAnimatedPatch } from '../engine/keyframe-operations'
import { LOOKS } from '../engine/layer-looks'
import { applyPreset, PRESETS } from '../engine/presets'
import type { Layer, LayerPatch, Project, Scene } from '../engine/types'
import type { Edit, RequestData } from './contract'

export interface Scope {
  project: Project
  scene: Scene
  frame: number
  ids: string[]
  audio: string | null
}

export function contextFor({ project, scene, frame, ids, audio }: Scope, includeText = false): RequestData['context'] {
  const clip = scene.audio.find(item => item.id === audio)
  const single = ids.length === 1 && scene.layers.find(layer => layer.id === ids[0])
  return {
    width: project.width, height: project.height, fps: project.fps, frame, frames: scene.durationFrames,
    background: scene.background,
    wording: includeText && single && single.type === 'text' && !single.captions ? single.text.slice(0, 500) : undefined,
    layers: scene.layers.length, audio: scene.audio.length,
    selected: clip ? [{ type: 'audio', locked: false, volume: clip.volume }] :
      scene.layers.filter(layer => ids.includes(layer.id)).map(layer => ({
        visible: layer.visible, animated: Object.values(layer.animation.tracks).some(keys => keys.length > 0),
        fill: layer.type === 'image' || layer.type === 'video' ? undefined : layer.fill,
        type: layer.type, locked: layer.locked, opacity: resolveLayerAtFrame(layer, frame).opacity,
        size: layer.type === 'text' ? layer.fontSize : undefined,
        volume: layer.type === 'video' ? layer.volume : undefined,
      })),
  }
}

const fonts = { serif: 'Georgia, Times New Roman, serif', modern: 'Inter, Segoe UI, sans-serif', display: 'Impact, Haettenschweiler, sans-serif' }
const styles = ['normal', 'bold', 'italic', 'italic bold'] as const
const colour = (v: string) => /^#[a-f\d]{6}$/i.test(v)
const percent = (v: string, max: number) => /^\d{1,3}$/.test(v) && Number(v) <= max

function change(layer: Layer, { action, value }: Edit, { project, scene, frame }: Scope): Layer {
  const at = Math.max(layer.inFrame, Math.min(frame, (layer.outFrame ?? scene.durationFrames) - 1))
  const patch = (changes: LayerPatch) => applyAnimatedPatch(layer, changes, at)
  const media = layer.type === 'video' || layer.type === 'image'
  switch (action) {
    case 'text':
      if (layer.type === 'text' && !layer.captions && value.length <= 500) return patch({ text: value })
      break
    case 'font':
      if (layer.type === 'text' && Object.hasOwn(fonts, value)) return patch({ fontFamily: fonts[value as keyof typeof fonts] })
      break
    case 'style': {
      const fontStyle = styles.find(s => s === value)
      if (layer.type === 'text' && fontStyle) return patch({ fontStyle })
      break
    }
    case 'size':
      if (layer.type === 'text') {
        const size = value === 'larger' ? Math.ceil(layer.fontSize * 1.15) : value === 'smaller' ? Math.floor(layer.fontSize * 0.85) : Number(value)
        if (Number.isInteger(size) && size > 0 && size <= 1000) return patch({ fontSize: size })
      }
      break
    case 'colour':
      if (!media && colour(value)) return patch({ fill: value, gradient: null })
      break
    case 'opacity':
      if (percent(value, 100)) return patch({ opacity: Number(value) / 100 })
      break
    case 'volume':
      if (layer.type === 'video' && percent(value, 200) && project.videoAssets.some(a => a.id === layer.assetId && a.hasSound))
        return patch({ volume: Number(value) / 100, muted: false })
      break
    case 'look': {
      const look = LOOKS.find(item => item.id === value)
      if (media && look) return patch({ adjust: look.adjust })
      break
    }
    case 'position': {
      const shown = resolveLayerAtFrame(layer, at)
      const bounds = layerBounds(shown)
      const x = shown.x + project.width / 2 - bounds.cx
      const y = shown.y + project.height / 2 - bounds.cy
      if (value === 'center') return patch({ x, y })
      if (value === 'top') return patch({ y: shown.y - bounds.y + project.height * 0.1 })
      if (value === 'bottom') return patch({ y: shown.y - bounds.y - bounds.height + project.height * 0.9 })
      if (value === 'left') return patch({ x: shown.x - bounds.x + project.width * 0.1 })
      if (value === 'right') return patch({ x: shown.x - bounds.x - bounds.width + project.width * 0.9 })
      break
    }
    case 'motion': {
      const preset = PRESETS.find(item => item.id === value)
      const end = Math.min(scene.durationFrames, layer.outFrame ?? scene.durationFrames)
      if (!preset || end <= layer.inFrame + 1) break
      return applyPreset(layer, preset.id, {
        frame: layer.inFrame, firstFrame: layer.inFrame, durationFrames: end,
        fps: project.fps, canvasWidth: project.width, canvasHeight: project.height,
      })
    }
  }
  return layer
}

export function describe({ action, value }: Edit): string {
  switch (action) {
    case 'position': return 'Move to ' + value
    case 'colour': return 'Fill ' + value
    case 'background': return 'Background ' + value
    case 'font': return ({ serif: 'Classic serif', modern: 'Modern sans', display: 'Display type' } as Record<string,string>)[value]
    case 'style': return 'Type style · ' + value
    case 'size': return 'Text size · ' + (isNaN(Number(value)) ? value : value + ' px')
    case 'text': return 'Replace with “' + value + '”'
    case 'opacity': return 'Opacity · ' + value + '%'
    case 'volume': return 'Unmuted · ' + value + '% volume'
    case 'look': return 'Look · ' + LOOKS.find(item => item.id === value)?.label
    case 'motion': return PRESETS.find(item => item.id === value)?.label + ' at clip start'
  }
}

export function previewEdits(scope: Scope, edits: Edit[]) {
  let scene = scope.scene
  const used: Edit[] = []
  const selected = new Set(scope.ids)
  // Styling and layout first, animation last so it uses the final position and opacity.
  const rank = (edit: Edit) => edit.action === 'motion' ? 2 : edit.action === 'position' ? 1 : 0
  for (const edit of [...edits].sort((a, b) => rank(a) - rank(b))) {
    const { action, value } = edit
    if (action === 'background' && colour(value) && scene.background !== value) {
      scene = { ...scene, background: value }
    } else if (action === 'volume' && scope.audio && percent(value, 200)) {
      const clip = scene.audio.find(item => item.id === scope.audio)
      if (!clip || (!clip.muted && clip.volume === Number(value) / 100)) continue
      scene = { ...scene, audio: scene.audio.map(item => item === clip ? { ...clip, volume: Number(value) / 100, muted: false } : item) }
    } else {
      let changed = false
      const layers = scene.layers.map(layer => {
        if (!selected.has(layer.id) || layer.locked || !layer.visible || layer.inFrame >= scene.durationFrames) return layer
        const result = change(layer, edit, scope)
        if (result === layer || JSON.stringify(layer) === JSON.stringify(result)) return layer
        changed = true
        return result
      })
      if (!changed) continue
      scene = { ...scene, layers }
    }
    used.push(edit)
  }
  return { scene, used }
}
