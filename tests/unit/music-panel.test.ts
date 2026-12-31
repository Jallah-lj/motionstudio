import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { MusicSearch } from '../../src/components/layout/MusicSearch'
import { useProjectStore } from '../../src/stores/project-store'

it('previews local files privately, matches a chart row and waits for Add before editing', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const rootNode = document.createElement('div')
  const root = createRoot(rootNode)
  const listing = { name: 'First light', id: '32', artistName: 'An artist', url: 'https://music.apple.com/lr/song/32' }
  const fetch = vi.fn(async () => Response.json([listing]))
  vi.stubGlobal('fetch', fetch)
  const revoke = vi.fn()
  const create = vi.fn(() => 'blob:local-test')
  const url = class extends URL {
    static createObjectURL = create
    static revokeObjectURL = revoke
  }
  vi.stubGlobal('URL', url)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const click = async (text: string) => {
    const found = [...rootNode.querySelectorAll('button')].find(button => button.textContent?.includes(text))
    expect(found, text).toBeTruthy()
    await act(async () => found!.click())
  }
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() { return { duration: 2 } }
  })
  const before = useProjectStore.getState().project
  const added = vi.fn()
  try {
    await act(async () => root.render(createElement(MusicSearch, { onAdded: added })))
    await click('My songs')
    await click('Choose songs')
    const picker = rootNode.querySelector<HTMLInputElement>('input[type=file]')!
    expect(picker.multiple).toBe(true)
    const file = new File(['audio'], 'An artist - First light.wav')
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode('RIFF....WAVE').buffer })
    Object.defineProperty(picker, 'files', { value: [file, new File(['audio'], 'Other song.mp3')] })
    await act(async () => { picker.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(fetch).not.toHaveBeenCalled()
    expect(rootNode.querySelector('audio')?.controls).toBe(true)
    expect(create).toHaveBeenCalledWith(file)
    await click('Worldwide')
    expect(revoke).toHaveBeenCalledWith('blob:local-test')
    expect(rootNode.querySelector('a')).toBeNull()
    expect(rootNode.textContent).toContain('Play here')
    await click('First light')
    expect(rootNode.querySelector('audio')?.getAttribute('src')).toBe('blob:local-test')
    expect(rootNode.textContent).toContain('Add to video')
    expect(useProjectStore.getState().project).toBe(before)
    expect(added).not.toHaveBeenCalled()
    await click('Add to video')
    const project = useProjectStore.getState().project
    expect(added).toHaveBeenCalledOnce()
    expect(project.scenes[0].audio[0].assetId).toBe(project.audioAssets[0].id)
    expect(project.audioAssets[0].name).toBe('An artist - First light')
    expect(rootNode.querySelector('audio')?.getAttribute('src')).toMatch(/^data:audio\/wav;base64,/)
    await click('Add to video')
    expect(useProjectStore.getState().project.audioAssets).toHaveLength(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
