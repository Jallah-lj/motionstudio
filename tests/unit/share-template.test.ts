import { beforeEach, describe, expect, it } from 'vitest'
import { builtInSound } from '../../src/audio/sound-library'
import { createImageLayer, createProject, createVideoLayer } from '../../src/engine/project-factory'
import { checkExport } from '../../src/engine/export-check'
import { photoSlots, replacePictures } from '../../src/engine/picture-frames'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import { propAsset } from '../../src/engine/props'
import { backdropOf } from '../../src/engine/resize'
import type { AudioAsset, AudioClip, ImageAsset, Project, VideoAsset } from '../../src/engine/types'
import { availableSlots } from '../../src/services/replace-photos'
import { markShared, OPENING_LENGTH, projectForShare, readMaker, readShareMode, templateSummary, withoutOwnMedia } from '../../src/services/share-template'
import { tellingFrame } from '../../src/services/start-from-template'
import { TEMPLATES } from '../../src/engine/templates'
import { useProjectStore } from '../../src/stores/project-store'
import { resetStores } from './helpers'

const photo = (id: string): ImageAsset => ({ id, name: `secret-${id}.jpg`, mimeType: 'image/jpeg', width: 400, height: 300, dataUrl: `data:image/jpeg;base64,${btoa(`secret-${id}`)}` })
const video: VideoAsset = { id: 'clip', name: 'secret-clip.mp4', mimeType: 'video/mp4', width: 640, height: 360, durationSeconds: 4, hasSound: true, size: 9 }
const voice: AudioAsset = { id: 'voice', name: 'secret-voice', mimeType: 'audio/webm', durationSeconds: 2, dataUrl: `data:audio/webm;base64,${btoa('secret-voice')}` }
const song: AudioAsset = { ...voice, id: 'song', name: 'Song', dataUrl: 'data:audio/webm;base64,AAAA', credit: { title: 'Song', artist: 'Band', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://archive.org/details/song' } }
const clip = (assetId: string): AudioClip => ({ id: `on-${assetId}`, name: assetId === 'voice' ? 'secret-voice' : assetId, assetId, startFrame: 0, offset: 0, duration: 1, volume: 1, fadeIn: 0, fadeOut: 0, muted: false })

/** A photo over its own blurred copy, one of them locked; the same photo again later; a cut-out; a video; a frame of the app; four sounds. */
function edit(): Project {
  const project = createProject()
  const [family, cut, original, unused] = ['family', 'cut', 'original', 'unused'].map(photo)
  const frame = { ...propAsset('tv'), dataUrl: 'data:image/webp;base64,AAAA' }
  const place = { x: 0, y: 0 }
  const front = { ...createImageLayer(family, { name: family.name, ...place }), inFrame: 0, outFrame: 30 }
  const layers = [
    { ...backdropOf(front), locked: true },
    { ...front, locked: true },
    { ...createImageLayer(family, { name: family.name, ...place }), inFrame: 30, outFrame: 60 },
    { ...createImageLayer(cut, { name: cut.name, ...place }), original: { assetId: original.id, offset: 0 }, inFrame: 60, outFrame: 80 },
    { ...createVideoLayer(video, video.name, 80, project), inFrame: 80 },
    createImageLayer(frame, { name: 'TV', ...place }),
  ].map((layer, zIndex) => ({ ...layer, zIndex }))
  const drum = builtInSound('chill')
  const audio = [clip(voice.id), clip(song.id), clip(drum.id)]
  return { ...project, assets: [family, cut, original, unused, frame], videoAssets: [video], audioAssets: [voice, song, drum], mediaIds: ['unused'], scenes: [{ ...project.scenes[0], layers, audio }] }
}

describe('sharing an edit as a template', () => {
  beforeEach(resetStores)

  it('leaves nothing of the owner’s files in it, not even their names', () => {
    const shared = projectForShare(edit(), 'empty')
    const text = markShared(serializeProject(shared), 'empty')
    expect(text).not.toMatch(/secret/)
    expect(text).not.toContain(btoa('secret').slice(0, 8))
    expect(shared.videoAssets).toEqual([])
    expect(shared.scenes[0].audio.map(({ assetId }) => assetId)).toEqual(['song', 'builtin-chill'])
    expect(shared.assets.map(({ id }) => id).sort()).toEqual(['photo-slot', 'photo-slot-1', 'prop-tv'])
    const read = deserializeProject(text)
    expect(read.ok && read.project).toEqual(shared)
  })

  it('hands the files over only when asked to, and never what is not in the edit', () => {
    const full = projectForShare(edit(), 'full')
    expect(full.assets.map(({ id }) => id)).toEqual(['family', 'cut', 'original', 'prop-tv'])
    expect(full.videoAssets).toHaveLength(1)
    expect(full.scenes[0].audio).toHaveLength(3)
  })

  it('says how many spaces there are and how many sounds are left out', () => {
    expect(templateSummary(edit())).toEqual({ spaces: 4, soundsLeftOut: 1 })
    expect(templateSummary(createProject())).toEqual({ spaces: 0, soundsLeftOut: 0 })
  })

  it('fills a photo and its blurred copy with one picture', () => {
    const template = withoutOwnMedia(edit())
    const [scene] = template.scenes
    expect(checkExport(template, scene, () => true).notes).toContain('4 places still need your own photos or videos.')
    const [first] = photoSlots(scene.layers)
    expect(first.zIndex).toBe(1)
    expect(scene.layers.some(({ locked }) => locked)).toBe(false)
    const filled = replacePictures(template, scene.id, new Map([[first.id, photo('mine')]]))
    expect(filled.scenes[0].layers.map((layer) => ('assetId' in layer ? layer.assetId : ''))).toEqual(['mine', 'mine', 'photo-slot', 'photo-slot', 'photo-slot', 'prop-tv'])
    expect(photoSlots(filled.scenes[0].layers)).toHaveLength(3)
  })

  it('offers the chosen space first, also when its blurred copy is chosen', () => {
    const template = withoutOwnMedia(edit())
    useProjectStore.getState().loadProject(template)
    const { layers } = template.scenes[0]
    expect(availableSlots(layers[3].id)[0].id).toBe(layers[3].id)
    expect(availableSlots(layers[0].id)[0].id).toBe(layers[1].id)
  })

  it('opens on a moment that shows the edit, not on an empty start', () => {
    expect(tellingFrame(createProject())).toBe(0)
    const birthday = TEMPLATES.find(({ id }) => id === 'birthday')!.create()
    const shown = tellingFrame(birthday)
    expect(shown).toBeGreaterThan(15)
    expect(shown).toBeLessThan(birthday.scenes[0].durationFrames - 15)
  })

  it('keeps the name of the maker, whatever it is made of, and only on templates', () => {
    const text = serializeProject(createProject())
    const read = (name: string) => readMaker(markShared(text, 'empty', name).slice(0, OPENING_LENGTH))
    expect(read('Jallah Studio')).toBe('Jallah Studio')
    expect(read('  "A\\B"\n Films  ')).toBe('"A\\B" Films')
    expect(read('🎬'.repeat(60))).toBe('🎬'.repeat(40))
    expect(read('"'.repeat(60))).toBe('"'.repeat(40))
    expect(read('  ')).toBe('')
    expect(readMaker(markShared(text, 'watch', 'Jallah'))).toBe('')
    expect(readShareMode(markShared(text, 'full', 'Jallah'))).toBe('full')
    expect(deserializeProject(markShared(text, 'full', 'Jallah')).ok).toBe(true)
    // A link made by hand cannot put a wall of text on the page.
    expect(readMaker(`{"template":"empty","by":"${'x'.repeat(500)}",`)).toHaveLength(40)
  })

  it('remembers the choice in the first characters', () => {
    const text = serializeProject(createProject())
    for (const mode of ['watch', 'empty', 'full'] as const) expect(readShareMode(markShared(text, mode).slice(0, 40))).toBe(mode)
    expect(readShareMode('{"template":"other",')).toBe('watch')
  })
})
