import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Icons } from '../../components/icons'
import { hasSafeZones, SAFE_ZONES } from '../../engine/safe-zones'
import type { SafeZone } from '../../engine/safe-zones'
import type { CanvasGuides } from '../../engine/types'
import { useCanvasStore } from '../../stores/canvas-store'
import { useProjectStore } from '../../stores/project-store'
import { useThemeStore } from '../../stores/theme-store'
import type { Point, Size } from '../../utils/viewport'
import styles from './CanvasOverlays.module.css'

const RULER = 20
type Axis = keyof CanvasGuides
const NONE: CanvasGuides = { x: [], y: [] }

interface OverlayProps {
  origin: Point
  scale: number
  viewport: Size
}

/** Help lines over the picture. They are part of the editor, never of the video. */
export function CanvasOverlays({ origin, scale, viewport }: OverlayProps) {
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const zone = useCanvasStore((state) => state.safeZone)
  const thirds = useCanvasStore((state) => state.thirds)
  const rulers = useCanvasStore((state) => state.rulers)
  const chosen = hasSafeZones({ width, height }) ? SAFE_ZONES.find(({ id }) => id === zone) : undefined
  return (
    <>
      <div className={styles.picture} style={{ left: origin.x, top: origin.y, width: width * scale, height: height * scale }} aria-hidden="true">
        {thirds && <div className={styles.thirds} data-testid="thirds" />}
        {chosen && <PhoneScreen zone={chosen} />}
      </div>
      {rulers && <Guides origin={origin} scale={scale} viewport={viewport} />}
    </>
  )
}

/** The covered parts shaded, with the app's own buttons and texts hinted at. */
function PhoneScreen({ zone }: { zone: SafeZone }) {
  const percent = (share: number) => `${share * 100}%`
  return (
    <div className={styles.phone} data-testid="safe-zone" data-zone={zone.id}>
      <div className={styles.covered} style={{ top: 0, left: 0, right: 0, height: percent(zone.top) }} />
      <div className={styles.covered} style={{ bottom: 0, left: 0, right: 0, height: percent(zone.bottom) }} />
      <div className={styles.covered} style={{ top: percent(zone.top), bottom: percent(zone.bottom), left: 0, width: percent(zone.left) }} />
      <div className={styles.covered} style={{ top: percent(zone.top), bottom: percent(zone.bottom), right: 0, width: percent(zone.right) }} />
      <div className={styles.safe} style={{ top: percent(zone.top), bottom: percent(zone.bottom), left: percent(zone.left), right: percent(zone.right) }} />
      <div className={styles.tabs} style={{ top: percent(zone.top * 0.62) }}><i /><i /><i /></div>
      <div className={styles.buttons} style={{ width: percent(zone.right), bottom: percent(zone.bottom) }}><i /><i /><i /><i /></div>
      <div className={styles.texts} style={{ left: percent(zone.left), bottom: percent(zone.bottom * 0.4) }}><i /><i /><i /></div>
    </div>
  )
}

/** Rulers to pull lines from, and the lines. A line dragged off the picture is gone. */
function Guides({ origin, scale, viewport }: OverlayProps) {
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const guides = useProjectStore((state) => state.project.guides) ?? NONE
  const setGuides = useProjectStore((state) => state.setGuides)
  /** `index` is null for a new line just pulled out of a ruler. */
  const [drag, setDrag] = useState<{ axis: Axis; index: number | null; at: number } | null>(null)
  const size = { x: width, y: height }

  const placeOf = (event: ReactPointerEvent<HTMLElement>, axis: Axis) => {
    const box = event.currentTarget.closest('[data-testid=canvas-guides]')!.getBoundingClientRect()
    const at = axis === 'x' ? (event.clientX - box.left - origin.x) / scale : (event.clientY - box.top - origin.y) / scale
    const middle = size[axis] / 2
    return Math.round(Math.abs(at - middle) * scale < 5 && !event.altKey ? middle : at)
  }
  const inside = (axis: Axis, at: number) => at >= 0 && at <= size[axis]
  const drop = () => {
    if (!drag) return
    const { axis, index, at } = drag
    setDrag(null)
    const rest = guides[axis].filter((_, other) => other !== index)
    if (!inside(axis, at) && index === null) return
    setGuides({ ...guides, [axis]: inside(axis, at) ? [...rest, at] : rest })
  }
  const handlers = (axis: Axis, index: number | null) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      setDrag({ axis, index, at: placeOf(event, axis) })
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) setDrag({ ...drag, at: placeOf(event, axis) })
    },
    onPointerUp: drop,
    onPointerCancel: () => setDrag(null),
  })
  const lines = (['x', 'y'] as const).flatMap((axis) => guides[axis].map((at, index) => ({ axis, index: index as number | null, at: drag?.axis === axis && drag.index === index ? drag.at : at })))
  if (drag && drag.index === null) lines.push({ axis: drag.axis, index: null, at: drag.at })

  return (
    <div className={styles.area} data-testid="canvas-guides" data-count={guides.x.length + guides.y.length}>
      {lines.map(({ axis, index, at }) => (
        <button
          key={`${axis}-${index}`}
          type="button"
          className={styles.guide}
          data-axis={axis}
          data-gone={!inside(axis, at) || undefined}
          style={axis === 'x' ? { left: Math.round(origin.x + at * scale) } : { top: Math.round(origin.y + at * scale) }}
          aria-label={`${axis === 'x' ? 'Vertical' : 'Horizontal'} line at ${at}`}
          title="Drag to move. Double-click to remove."
          data-testid="canvas-guide"
          {...handlers(axis, index)}
          onDoubleClick={() => setGuides({ ...guides, [axis]: guides[axis].filter((_, other) => other !== index) })}
          onKeyDown={(event) => {
            const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0)
            const removing = event.key === 'Delete' || event.key === 'Backspace'
            if (index === null || (step === 0 && !removing)) return
            event.preventDefault()
            event.stopPropagation()
            setGuides({ ...guides, [axis]: removing ? guides[axis].filter((_, other) => other !== index) : guides[axis].map((value, other) => (other === index ? value + step : value)) })
          }}
        >
          {drag?.axis === axis && drag.index === index && <output>{at}</output>}
        </button>
      ))}
      <Ruler axis="y" origin={origin.y} scale={scale} length={viewport.height} size={height} handlers={handlers('x', null)} />
      <Ruler axis="x" origin={origin.x} scale={scale} length={viewport.width} size={width} handlers={handlers('y', null)} />
      <div className={styles.corner} />
    </div>
  )
}

/** Distance between numbers: the first round one that leaves them room. */
const stepFor = (scale: number) => [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((step) => step * scale >= 56) ?? 10_000

function Ruler({ axis, origin, scale, length, size, handlers }: { axis: Axis; origin: number; scale: number; length: number; size: number; handlers: object }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useThemeStore((state) => state.theme)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const density = window.devicePixelRatio || 1
    const flat = axis === 'x'
    canvas.width = Math.round((flat ? length : RULER) * density)
    canvas.height = Math.round((flat ? RULER : length) * density)
    context.scale(density, density)
    const style = getComputedStyle(canvas)
    // The stretch the picture takes up.
    context.fillStyle = style.getPropertyValue('--color-hover')
    context.fillRect(flat ? origin : 0, flat ? 0 : origin, flat ? size * scale : RULER, flat ? RULER : size * scale)
    context.fillStyle = style.color
    context.strokeStyle = style.color
    context.font = '9.5px system-ui, sans-serif'
    context.textBaseline = 'top'
    const step = stepFor(scale)
    const small = step / 5
    for (let value = Math.floor(-origin / scale / small) * small; value * scale + origin < length; value += small) {
      const at = Math.round(origin + value * scale) + 0.5
      const large = Math.abs(value / step - Math.round(value / step)) < 1e-6
      context.globalAlpha = large ? 0.8 : 0.35
      context.beginPath()
      if (flat) {
        context.moveTo(at, large ? 0 : RULER - 5)
        context.lineTo(at, RULER)
      } else {
        context.moveTo(large ? 0 : RULER - 5, at)
        context.lineTo(RULER, at)
      }
      context.stroke()
      if (!large) continue
      context.globalAlpha = 1
      if (flat) context.fillText(String(Math.round(value)), at + 3, 2)
      else {
        context.save()
        context.translate(2, at + 3)
        context.rotate(-Math.PI / 2)
        context.textAlign = 'right'
        context.fillText(String(Math.round(value)), 0, 0)
        context.restore()
      }
    }
  }, [axis, origin, scale, length, size, theme])
  return (
    <div className={styles.ruler} data-axis={axis} title={`Drag onto the picture for a ${axis === 'x' ? 'horizontal' : 'vertical'} line`} data-testid={`ruler-${axis}`} {...handlers}>
      <canvas ref={ref} style={axis === 'x' ? { width: length, height: RULER } : { width: RULER, height: length }} />
    </div>
  )
}

/** Everything that helps to place things, in one menu. */
export function GuidesMenu({ className }: { className: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const project = useProjectStore((state) => state.project)
  const setGuides = useProjectStore((state) => state.setGuides)
  const { safeZone, setSafeZone, thirds, toggleThirds, rulers, toggleRulers, paths, togglePaths } = useCanvasStore()
  const tall = hasSafeZones(project)
  const guides = project.guides ?? NONE
  const count = guides.x.length + guides.y.length

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])

  return (
    <div ref={ref} className={styles.menuAnchor}>
      <button type="button" className={className} data-active={(tall && safeZone !== null) || thirds || rulers || undefined} aria-expanded={open} aria-label="Safe zones and guides" title="Safe zones and guides" onClick={() => setOpen(!open)} data-testid="guides-menu">
        <Icons.SafeZone />
      </button>
      {open && (
        <div className={styles.menu} role="dialog" aria-label="Safe zones and guides">
          <h4>Safe zones</h4>
          <div className={styles.zones} role="radiogroup" aria-label="Safe zones">
            {[{ id: null, label: 'Off' }, ...SAFE_ZONES].map(({ id, label }) => (
              <button key={label} type="button" role="radio" aria-checked={(tall ? safeZone : null) === id} disabled={!tall && id !== null} onClick={() => setSafeZone(id)} data-testid={`safe-zone-${id ?? 'off'}`}>
                {label}
              </button>
            ))}
          </div>
          <p>{tall ? 'Keep text and faces inside the frame. The app covers the rest with its buttons.' : 'For tall videos, such as 1080 × 1920.'}</p>
          <h4>Guides</h4>
          <label>
            <input type="checkbox" checked={thirds} onChange={toggleThirds} data-testid="toggle-thirds" /> Thirds
          </label>
          <label>
            <input type="checkbox" checked={paths} onChange={togglePaths} data-testid="toggle-paths" /> Motion paths
          </label>
          <label>
            <input type="checkbox" checked={rulers} onChange={toggleRulers} data-testid="toggle-rulers" /> Rulers and lines
          </label>
          {rulers && (
            <>
              <p>Drag a line out of a ruler, or add one here. Objects snap to it.</p>
              <div className={styles.menuActions}>
                <button type="button" onClick={() => setGuides({ ...guides, x: [...guides.x, project.width / 2] })} data-testid="add-vertical-guide">Vertical</button>
                <button type="button" onClick={() => setGuides({ ...guides, y: [...guides.y, project.height / 2] })} data-testid="add-horizontal-guide">Horizontal</button>
                <button type="button" disabled={count === 0} onClick={() => setGuides(NONE)} data-testid="clear-guides">Remove all</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
