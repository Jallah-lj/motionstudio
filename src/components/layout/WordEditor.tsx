import { Fragment, useMemo, useState } from 'react'
import { quietBetween, transcriptOf } from '../../engine/narration'
import type { TextLayer } from '../../engine/types'
import { cutMoments } from '../../services/edit-words'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import box from './AutoCaptions.module.css'
import styles from './WordEditor.module.css'

/** Long videos have thousands of words; this many are shown around the playhead. */
const SHOWN = 600
const LEAST_PAUSE = 0.7
const KEPT_PAUSE = 0.24

/** Cuts a video by its words: take a word out of the text and the moment it was said is gone. */
export function WordEditor() {
  const layer = useProjectStore((state) => selectActiveScene(state).layers.find((one): one is TextLayer => one.type === 'text' && one.captions !== null && one.visible))
  return layer?.captions?.length ? <Words key={layer.id} captions={layer.captions} /> : null
}

function Words({ captions }: { captions: NonNullable<TextLayer['captions']> }) {
  const fps = useProjectStore((state) => state.project.fps)
  const duration = useProjectStore((state) => selectActiveScene(state).durationFrames)
  const frame = useEditorStore((state) => state.currentFrame)
  const setFrame = useEditorStore((state) => state.setFrame)
  const words = useMemo(() => transcriptOf(captions), [captions])
  const pauses = useMemo(() => quietBetween(words, LEAST_PAUSE * fps, KEPT_PAUSE * fps), [words, fps])
  // What is chosen belongs to one wording: after a cut or an undo the numbers mean other words.
  const [picked, setPicked] = useState<{ of: unknown; words: ReadonlySet<number>; last: number }>({ of: null, words: new Set(), last: -1 })
  const chosen = picked.of === words ? picked.words : new Set<number>()
  const choose = (numbers: Iterable<number>, last = -1) => setPicked({ of: words, words: new Set(numbers), last })
  const fillers = words.flatMap((word, index) => (word.filler ? [index] : []))
  const speaking = words.findLastIndex(({ from }) => from <= frame)
  const first = Math.max(0, Math.min(words.length - SHOWN, Math.floor((speaking - SHOWN / 2) / 100) * 100))

  const press = (index: number, far: boolean) => {
    if (far && picked.of === words && picked.last >= 0) {
      const [from, to] = [Math.min(picked.last, index), Math.max(picked.last, index)]
      choose([...chosen, ...Array.from({ length: to - from + 1 }, (_, step) => from + step)], index)
      return
    }
    const next = new Set(chosen)
    if (!next.delete(index)) next.add(index)
    choose(next, index)
    setFrame(words[index].from, duration)
  }

  return (
    <section className={box.box} aria-label="Edit by words" data-testid="word-editor">
      <h3>
        <Icons.Scissors /> Edit by words
      </h3>
      <p>Tap the words you don’t want, then cut them. Picture, voice and captions go together; music plays on. Hold Shift to choose a whole stretch.</p>
      <div className={styles.quick}>
        <button type="button" disabled={fillers.length === 0} onClick={() => choose(fillers)} data-testid="words-fillers">
          Choose “um” and “uh” ({fillers.length})
        </button>
        <button type="button" disabled={pauses.length === 0} onClick={() => cutMoments(pauses)} data-testid="words-pauses">
          Cut long pauses ({pauses.length})
        </button>
      </div>
      <div className={styles.words} role="group" aria-label="Words of the video">
        {first > 0 && <span className={styles.more}>…</span>}
        {words.slice(first, first + SHOWN).map((word, offset) => {
          const index = first + offset
          const pause = pauses.find(({ before }) => before === index)
          return (
            <Fragment key={index}>
              {pause && (
                <button type="button" className={styles.pause} title="Cut this pause" onClick={() => cutMoments([pause])}>
                  {((pause.to - pause.from) / fps).toFixed(1)} s
                </button>
              )}
              <button type="button" aria-pressed={chosen.has(index)} data-filler={word.filler || undefined} data-current={index === speaking && frame < word.to ? '' : undefined} onClick={(event) => press(index, event.shiftKey)} data-testid="word">
                {word.text}
              </button>
            </Fragment>
          )
        })}
        {first + SHOWN < words.length && <span className={styles.more}>…</span>}
      </div>
      {chosen.size > 0 && (
        <div className={styles.quick}>
          <button type="button" className={styles.cut} onClick={() => cutMoments([...chosen].map((index) => words[index]))} data-testid="words-cut">
            <Icons.Scissors /> Cut {chosen.size} {chosen.size === 1 ? 'word' : 'words'}
          </button>
          <button type="button" onClick={() => choose([])}>
            Keep them
          </button>
        </div>
      )}
    </section>
  )
}
