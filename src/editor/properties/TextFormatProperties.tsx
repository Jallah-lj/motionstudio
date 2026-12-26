import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Icons } from '../../components/icons'
import { ColorField } from '../../components/ui/ColorField'
import { Section } from '../../components/ui/Section'
import { createTextBox, createTextMotion, DEFAULT_LINE_HEIGHT, DEFAULT_TEXT_BOX, formatRange, lookAt, repeats, TEXT_MOTION_LABELS, wordAt } from '../../engine/text-format'
import { KINETIC_STYLES, makeKinetic } from '../../engine/kinetic-text'
import type { KineticStyle } from '../../engine/kinetic-text'
import { layerOnCanvas } from '../../engine/layer-transitions'
import { applyKinetic, measureWith } from '../../services/kinetic-text'
import { TEXT_CASES, TEXT_ORDERS, TEXT_UNITS } from '../../engine/types'
import type { LayerPatch, TextBox, TextCase, TextLayer, TextLook, TextMotion, TextMotionKind, TextOrder } from '../../engine/types'
import { arrivalFrames } from '../../render/text-layout'
import { layoutOf, richTextScene } from '../../render/rich-text'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../../stores/project-store'
import { useThemeStore } from '../../stores/theme-store'
import { Row, SliderRow } from './rows'
import panel from './PropertiesPanel.module.css'
import styles from './TextFormatProperties.module.css'

type Update = (patch: LayerPatch, coalesceKey?: string) => void
interface Props {
  layer: TextLayer
  onUpdate: Update
}

const isBold = (style: TextLayer['fontStyle']) => style.includes('bold')
const isItalic = (style: TextLayer['fontStyle']) => style.includes('italic')
const styleOf = (bold: boolean, italic: boolean): TextLayer['fontStyle'] => (bold ? (italic ? 'italic bold' : 'bold') : italic ? 'italic' : 'normal')

/** Gives the words marked in the text field a look of their own. */
export function WordFormatBar({ layer, onUpdate, field }: Props & { field: RefObject<HTMLTextAreaElement | null> }) {
  const [range, setRange] = useState<{ start: number; end: number } | null>(null)
  const { text, spans } = layer

  useEffect(() => {
    const area = field.current
    if (!area) return
    // A cursor inside a word means that word.
    const read = () => {
      const { selectionStart: start, selectionEnd: end, value } = area
      const next = start === end ? wordAt(value, start) : { start, end }
      setRange(next.end > next.start ? next : null)
    }
    for (const event of ['select', 'keyup', 'pointerup', 'focus'] as const) area.addEventListener(event, read)
    return () => {
      for (const event of ['select', 'keyup', 'pointerup', 'focus'] as const) area.removeEventListener(event, read)
    }
  }, [field])

  const end = Math.min(range?.end ?? 0, text.length)
  const start = Math.min(range?.start ?? 0, end)
  const chosen = text.slice(start, end).trim()
  if (!chosen) {
    return (
      <p className={styles.tip} data-testid="word-format-tip">
        Select words in the text to give them their own colour, size or highlight.
      </p>
    )
  }

  const look = lookAt(spans, start) ?? ({} as TextLook)
  const fontStyle = look.fontStyle ?? layer.fontStyle
  const set = (change: Partial<Record<keyof TextLook, TextLook[keyof TextLook] | undefined>>, key?: string) => onUpdate({ spans: formatRange(spans, start, end, change, text.length) ?? [] }, key)
  const setStyle = (bold: boolean, italic: boolean) => {
    const next = styleOf(bold, italic)
    set({ fontStyle: next === layer.fontStyle ? undefined : next })
  }
  const size = Math.round((look.size ?? 1) * 100)
  return (
    <div className={styles.format} data-testid="word-format">
      <header>
        <span title={chosen}>{chosen}</span>
        <button type="button" onClick={() => set({ color: undefined, fontStyle: undefined, size: undefined, mark: undefined })} disabled={!lookAt(spans, start)} data-testid="word-clear">
          Like the rest
        </button>
      </header>
      <div className={styles.tools}>
        <button type="button" aria-label="Bold" title="Bold" aria-pressed={isBold(fontStyle)} onPointerDown={(event) => event.preventDefault()} onClick={() => setStyle(!isBold(fontStyle), isItalic(fontStyle))} data-testid="word-bold">
          <Icons.Bold />
        </button>
        <button type="button" aria-label="Italic" title="Italic" aria-pressed={isItalic(fontStyle)} onPointerDown={(event) => event.preventDefault()} onClick={() => setStyle(isBold(fontStyle), !isItalic(fontStyle))} data-testid="word-italic">
          <Icons.Italic />
        </button>
        <button type="button" aria-label="Highlight" title="Highlight" aria-pressed={look.mark !== undefined} onPointerDown={(event) => event.preventDefault()} onClick={() => set({ mark: look.mark ? undefined : '#ffd54a' })} data-testid="word-mark">
          <Icons.Highlighter />
        </button>
        <label className={styles.size}>
          <input type="range" min={50} max={250} step={5} value={size} aria-label="Size of these words" onChange={(event) => set({ size: Number(event.target.value) / 100 }, `word-size-${layer.id}`)} data-testid="word-size" />
          <output>{size}%</output>
        </label>
      </div>
      <Row label="Colour">
        <ColorField label="Colour of these words" value={look.color ?? layer.fill} onCommit={(color) => set({ color }, `word-color-${layer.id}`)} testId="word-color" />
        {look.mark ? <ColorField label="Highlight colour" value={look.mark} onCommit={(mark) => set({ mark }, `word-mark-${layer.id}`)} testId="word-mark-color" /> : <span />}
      </Row>
    </div>
  )
}

const CASE_NAMES: Record<TextCase, string> = { upper: 'Capitals', lower: 'Small letters', title: 'Capital first' }
const CASE_ICONS = { upper: Icons.Uppercase, lower: Icons.Lowercase, title: Icons.TitleCase }

/** Letter case and the room between letters and lines. */
export function SpacingProperties({ layer, onUpdate }: Props) {
  return (
    <>
      <Row label="Letters">
        <div className={styles.cases} role="group" aria-label="Capital letters">
          <button type="button" aria-pressed={!layer.textCase} title="As typed" onClick={() => onUpdate({ textCase: undefined })} data-testid="case-typed">
            Typed
          </button>
          {TEXT_CASES.map((textCase) => {
            const Icon = CASE_ICONS[textCase]
            return (
              <button key={textCase} type="button" aria-pressed={layer.textCase === textCase} aria-label={CASE_NAMES[textCase]} title={CASE_NAMES[textCase]} onClick={() => onUpdate({ textCase })} data-testid={`case-${textCase}`}>
                <Icon />
              </button>
            )
          })}
        </div>
      </Row>
      {!layer.captions && (
        <>
          <SliderRow label="Letter space" unit="%" min={-10} max={60} value={layer.letterSpacing ?? 0} onChange={(letterSpacing) => onUpdate({ letterSpacing }, `letter-spacing-${layer.id}`)} testId="letter-spacing" />
          <SliderRow label="Line space" unit="×" min={0.7} max={2.5} step={0.05} decimals={2} value={layer.lineHeight ?? DEFAULT_LINE_HEIGHT} onChange={(lineHeight) => onUpdate({ lineHeight }, `line-height-${layer.id}`)} testId="line-height" />
        </>
      )}
    </>
  )
}

const BENDS = [
  { label: 'Straight', bend: 0 },
  { label: 'Arch', bend: 30 },
  { label: 'Smile', bend: -30 },
  { label: 'Circle', bend: 100 },
]

/** Bending the text and putting a panel behind it. */
export function TextShapeProperties({ layer, onUpdate }: Props) {
  const { box, bend = 0 } = layer
  const setBox = (change: Partial<TextBox>, key?: string) => onUpdate({ box: { ...(box ?? DEFAULT_TEXT_BOX), ...change } }, key)
  return (
    <Section id="text-shape" title="Curve and background" defaultOpen={bend !== 0 || box !== undefined}>
      <div className={panel.chips} role="group" aria-label="Curve">
        {BENDS.map((each) => (
          <button key={each.label} type="button" aria-pressed={bend === each.bend} onClick={() => onUpdate({ bend: each.bend })} data-testid={`bend-${each.label.toLowerCase()}`}>
            {each.label}
          </button>
        ))}
      </div>
      <SliderRow label="Curve" min={-100} max={100} value={bend} onChange={(value) => onUpdate({ bend: value }, `bend-${layer.id}`)} testId="text-bend" />
      <label className={panel.check}>
        <input type="checkbox" checked={box !== undefined} onChange={(event) => onUpdate({ box: event.target.checked ? createTextBox(layer.fill) : undefined })} data-testid="text-box" />
        <span>Background behind the text</span>
      </label>
      {box && (
        <>
          <Row label="Colour">
            <ColorField label="Background colour" value={box.color} onCommit={(color) => setBox({ color }, `box-color-${layer.id}`)} testId="text-box-color" />
          </Row>
          <Row label="Shape">
            <div className={panel.segmented} role="radiogroup" aria-label="Background shape">
              {([['text', 'One panel'], ['lines', 'Each line']] as const).map(([fit, label]) => (
                <button key={fit} type="button" role="radio" aria-checked={box.fit === fit} data-active={box.fit === fit || undefined} onClick={() => setBox({ fit })} data-testid={`text-box-${fit}`}>
                  {label}
                </button>
              ))}
            </div>
          </Row>
          <SliderRow label="Room" unit="%" min={0} max={120} value={box.padding} onChange={(padding) => setBox({ padding }, `box-padding-${layer.id}`)} testId="text-box-padding" />
          <SliderRow label="Round" unit="%" min={0} max={100} value={box.radius} onChange={(radius) => setBox({ radius }, `box-radius-${layer.id}`)} testId="text-box-radius" />
          <SliderRow label="Opacity" unit="%" min={0} max={100} value={Math.round(box.opacity * 100)} onChange={(opacity) => setBox({ opacity: opacity / 100 }, `box-opacity-${layer.id}`)} testId="text-box-opacity" />
        </>
      )}
    </Section>
  )
}

/** Plays the text's entrance on the canvas and puts the playhead back, or to where the text is readable. */
function playMotion(id: string): void {
  const state = useProjectStore.getState()
  const layer = selectLayers(state).find((candidate) => candidate.id === id)
  if (layer?.type !== 'text' || !layer.motion) return
  const { durationFrames } = selectActiveScene(state)
  const { currentFrame, playPart, showPart } = useEditorStore.getState()
  const arrived = arrivalFrames(layer.motion, layoutOf(layer).centers[layer.motion.by].length)
  const end = Math.min(layer.outFrame ?? durationFrames, durationFrames)
  const settled = Math.min(end - 1, layer.inFrame + arrived)
  const before = playPart?.back ?? currentFrame
  showPart(layer.inFrame, Math.min(end, settled + Math.round(state.project.fps * 0.5) + 1), before >= settled && before < end ? before : settled)
}

const UNIT_NAMES: Record<TextMotion['by'], string> = { letter: 'Letters', word: 'Words', line: 'Lines' }

/** Letters, words or lines that move one after another. */
export function TextMotionProperties({ layer, onUpdate }: Props) {
  const fps = useProjectStore((state) => state.project.fps)
  const { motion } = layer
  const set = (change: Partial<TextMotion>, key?: string) => {
    if (motion) onUpdate({ motion: { ...motion, ...change } }, key)
  }
  const choose = (kind: TextMotionKind) => {
    onUpdate({ motion: createTextMotion(kind, fps) })
    playMotion(layer.id)
  }
  const loops = motion !== undefined && repeats(motion.kind)
  return (
    <Section id="text-motion" title="Letter animation">
      <div className={styles.motions} role="group" aria-label="Letter animation">
        <button type="button" aria-pressed={!motion} onClick={() => onUpdate({ motion: undefined })} data-testid="text-motion-none">
          <span className={styles.none}>Abc</span>
          None
        </button>
        {TEXT_MOTION_LABELS.map(({ kind, label }) => (
          <button key={kind} type="button" aria-pressed={motion?.kind === kind} onClick={() => choose(kind)} data-testid={`text-motion-${kind}`}>
            <MotionSample kind={kind} />
            {label}
          </button>
        ))}
      </div>
      {motion && (
        <>
          <Row label="Moves by">
            <div className={panel.segmented} role="radiogroup" aria-label="What moves">
              {TEXT_UNITS.map((by) => (
                <button key={by} type="button" role="radio" aria-checked={motion.by === by} data-active={motion.by === by || undefined} onClick={() => set({ by })} data-testid={`text-motion-by-${by}`}>
                  {UNIT_NAMES[by]}
                </button>
              ))}
            </div>
          </Row>
          <SliderRow label={loops ? 'One round' : 'Time each'} unit="s" min={0.05} max={3} step={0.05} decimals={2} value={Math.round((motion.frames / fps) * 100) / 100} onChange={(seconds) => set({ frames: Math.max(1, Math.round(seconds * fps)) }, `motion-frames-${layer.id}`)} testId="text-motion-time" />
          <SliderRow label="Apart" unit="s" min={0} max={1} step={0.01} decimals={2} value={Math.round((motion.stagger / fps) * 100) / 100} onChange={(seconds) => set({ stagger: Math.round(seconds * fps * 10) / 10 }, `motion-stagger-${layer.id}`)} testId="text-motion-stagger" />
          <Row label="Order">
            <select className={panel.select} value={motion.order ?? 'forward'} aria-label="Order" onChange={(event) => set({ order: event.target.value === 'forward' ? undefined : (event.target.value as TextOrder) })} data-testid="text-motion-order">
              {TEXT_ORDERS.map((order) => (
                <option key={order} value={order}>{ORDER_NAMES[order]}</option>
              ))}
            </select>
          </Row>
          {motion.kind === 'marker' && (
            <Row label="Colour">
              <ColorField label="Highlighter colour" value={motion.color} onCommit={(color) => set({ color }, `motion-color-${layer.id}`)} testId="text-motion-color" />
            </Row>
          )}
          {!loops && (
            <label className={panel.check}>
              <input type="checkbox" checked={motion.leave} onChange={(event) => set({ leave: event.target.checked })} data-testid="text-motion-leave" />
              <span>
                Leave the same way
                <small>At the end of this text on the timeline</small>
              </span>
            </label>
          )}
          <button type="button" className={panel.actionButton} style={{ width: '100%', marginTop: 8 }} onClick={() => playMotion(layer.id)} data-testid="play-text-motion">
            <Icons.Play /> Play it
          </button>
        </>
      )}
    </Section>
  )
}

const ORDER_NAMES: Record<TextOrder, string> = { forward: 'First to last', backward: 'Last to first', middle: 'From the middle', random: 'Mixed up' }

/** Turns the whole text into a sequence of large moving words. */
export function KineticProperties({ layer }: { layer: TextLayer }) {
  return (
    <Section id="kinetic" title="Kinetic text">
      <div className={styles.kinetic} role="group" aria-label="Kinetic text style">
        {KINETIC_STYLES.map(({ id, label, hint }) => (
          <button key={id} type="button" disabled={layer.text.trim() === '' || layer.locked} onClick={() => applyKinetic(layer, id)} title={hint} data-testid={`kinetic-${id}`}>
            <KineticSample style={id} />
            {label}
          </button>
        ))}
      </div>
      <p className={styles.kineticNote}>Splits your text into moving parts, in time with the markers on the timeline. Undo brings it back.</p>
    </Section>
  )
}

const STAGE = { width: 160, height: 100, fps: 60 }

/** A short example in the style itself, drawn by the same code as the canvas. Plays while pointed at. */
function KineticSample({ style }: { style: KineticStyle }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    const trigger = canvas?.closest('button')
    if (!canvas || !context || !trigger) return
    canvas.width = STAGE.width * 2
    canvas.height = STAGE.height * 2
    const source = { type: 'text', text: 'Make every word count!', fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontStyle: 'bold', fontSize: 20, fill: '#ffffff', strokeWidth: 0, shadow: null, opacity: 1, visible: true, captions: null } as unknown as TextLayer
    const words = makeKinetic(source, { style, canvas: STAGE, from: 0, beats: [], measure: measureWith(source, true) })
    const end = Math.max(...words.map((word) => word.outFrame ?? 0))
    const draw = (frame: number) => {
      context.setTransform(2, 0, 0, 2, 0, 0)
      context.clearRect(0, 0, STAGE.width, STAGE.height)
      for (const word of words) {
        const shown = layerOnCanvas(word, frame, end)
        if (!shown.visible) continue
        context.save()
        context.translate(shown.x, shown.y)
        const scene = richTextScene(shown) as unknown as (target: { _context: CanvasRenderingContext2D }) => void
        scene({ _context: context })
        context.restore()
      }
    }
    const rest = (words[Math.min(words.length, 4) - 1].outFrame ?? end) - (style === 'punch' ? 6 : 34)
    draw(rest)
    let running = 0
    const stop = () => {
      cancelAnimationFrame(running)
      running = 0
      draw(rest)
    }
    const play = () => {
      if (running || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const start = performance.now()
      const step = (now: number) => {
        draw((((now - start) / 1000) * STAGE.fps) % end)
        running = requestAnimationFrame(step)
      }
      running = requestAnimationFrame(step)
    }
    const events = [['pointerenter', play], ['focus', play], ['pointerleave', stop], ['blur', stop]] as const
    for (const [name, handler] of events) trigger.addEventListener(name, handler)
    return () => {
      cancelAnimationFrame(running)
      for (const [name, handler] of events) trigger.removeEventListener(name, handler)
    }
  }, [style])
  return <canvas ref={ref} aria-hidden="true" />
}

const SAMPLE = { width: 84, height: 40, fps: 60, frames: 100 }

/** The animation itself on a few letters, drawn by the same code as the canvas. Plays while pointed at. */
function MotionSample({ kind }: { kind: TextMotionKind }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useThemeStore((state) => state.theme)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    const trigger = canvas?.closest('button')
    if (!canvas || !context || !trigger) return
    const density = 2
    canvas.width = SAMPLE.width * density
    canvas.height = SAMPLE.height * density
    const motion = createTextMotion(kind, SAMPLE.fps)
    const draw = (since: number) => {
      const layer = {
        type: 'text', text: kind === 'marker' ? 'Abc de' : 'Abcde', width: SAMPLE.width, height: 24, fontSize: 20, fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', fontStyle: 'bold', align: 'center', fill: getComputedStyle(canvas).color,
        strokeWidth: 0, reveal: 1, gradient: null, motion: { ...motion, by: kind === 'marker' ? 'word' : 'letter', stagger: kind === 'marker' ? 16 : 5 }, played: { since, left: null },
      } as unknown as TextLayer
      context.setTransform(density, 0, 0, density, 0, 0)
      context.clearRect(0, 0, SAMPLE.width, SAMPLE.height)
      context.translate(0, 9)
      const scene = richTextScene(layer) as unknown as (target: { _context: CanvasRenderingContext2D }) => void
      scene({ _context: context })
    }
    // At rest a moving kind is shown mid-way, so that the tiles differ.
    const rest = repeats(kind) ? 22 : SAMPLE.frames
    draw(rest)
    let running = 0
    const stop = () => {
      cancelAnimationFrame(running)
      running = 0
      draw(rest)
    }
    const play = () => {
      if (running || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const start = performance.now()
      const step = (now: number) => {
        draw((((now - start) / 1000) * SAMPLE.fps) % (repeats(kind) ? 84 : SAMPLE.frames))
        running = requestAnimationFrame(step)
      }
      running = requestAnimationFrame(step)
    }
    const events = [['pointerenter', play], ['focus', play], ['pointerleave', stop], ['blur', stop]] as const
    for (const [name, handler] of events) trigger.addEventListener(name, handler)
    return () => {
      cancelAnimationFrame(running)
      for (const [name, handler] of events) trigger.removeEventListener(name, handler)
    }
  }, [kind, theme])
  return <canvas ref={ref} className={styles.sample} aria-hidden="true" />
}
