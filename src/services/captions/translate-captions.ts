import { sentenceGroups, spreadOver } from '../../engine/narration'
import type { CaptionCue } from '../../engine/types'

/** Translating captions with the translator that is built into the browser. Nothing is sent anywhere. */

interface BrowserTranslator {
  translate: (text: string) => Promise<string>
  destroy?: () => void
}
interface TranslatorMaker {
  availability: (pair: { sourceLanguage: string; targetLanguage: string }) => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create: (options: { sourceLanguage: string; targetLanguage: string; signal?: AbortSignal; monitor?: (monitor: EventTarget) => void }) => Promise<BrowserTranslator>
}

const maker = (): TranslatorMaker | undefined => (globalThis as { Translator?: TranslatorMaker }).Translator
export const canTranslate = (): boolean => maker() !== undefined

export interface TranslateProgress {
  stage: 'download' | 'translate'
  done: number
}

export async function translateCues(cues: readonly CaptionCue[], from: string, to: string, onProgress: (progress: TranslateProgress) => void, signal: AbortSignal): Promise<CaptionCue[]> {
  const Translator = maker()
  if (!Translator) throw new Error('This browser has no translator of its own. Chrome on a computer has one.')
  const pair = { sourceLanguage: from, targetLanguage: to }
  onProgress({ stage: 'download', done: 0 })
  // Asked for first: the browser only downloads a language right after a click, and waiting for anything else would use that up.
  const making = Translator.create({ ...pair, signal, monitor: (monitor) => monitor.addEventListener('downloadprogress', (event) => onProgress({ stage: 'download', done: (event as ProgressEvent).loaded })) })
  let translator: BrowserTranslator
  try {
    translator = await making
  } catch (error) {
    if (signal.aborted) throw error
    if ((await Translator.availability(pair).catch(() => 'unavailable')) === 'unavailable') throw new Error('Your browser can’t translate between these two languages.', { cause: error })
    throw error
  }
  try {
    const result: CaptionCue[] = []
    // Whole sentences: half of one makes no sense in another language.
    const sentences = sentenceGroups(cues, 15)
    for (const [index, lines] of sentences.entries()) {
      signal.throwIfAborted()
      onProgress({ stage: 'translate', done: index / sentences.length })
      const text = (await translator.translate(lines.map((line) => line.text).join(' '))).trim()
      if (text) result.push(...spreadOver(text, lines))
    }
    return result
  } finally {
    translator.destroy?.()
  }
}
