import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ZOOM_STEP } from '../../editor/canvas/zoom-step'
import { gapsBetweenClips } from '../../engine/ripple-operations'
import { hasSafeZones, SAFE_ZONES } from '../../engine/safe-zones'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { closeAllGaps } from '../../services/clip-editing'
import { useCanvasStore } from '../../stores/canvas-store'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { useTimelineStore } from '../../stores/timeline-store'
import { Icons } from '../icons'
import { hasOwnPhoneButton } from './library-groups'
import styles from './PhoneToolbar.module.css'
import { clampScale } from './timeline-scale'

/** The tools on phones: the most used ones first, each with its name under it. */
export function PhoneToolbar({ onAddMedia }: { onAddMedia: () => void }) {
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const openLibrary = useEditorStore((state) => state.openLibrary)
  const libraryTab = useEditorStore((state) => state.libraryTab)
  const togglePanel = useEditorStore((state) => state.toggleRightPanel)
  const [more, setMore] = useState<MoreTab | null>(null)
  // What can be done with a selection takes the place of the tools.
  const selecting = useSelectionStore((state) => state.selectedIds.length > 0 || state.selectedAudioId !== null || state.selectedKeyframes.length > 0)
  if (more && !isPreviewing && !selecting) return <MoreTray tab={more} onTab={setMore} onClose={() => setMore(null)} />

  return (
    <nav className={styles.toolbar} aria-label="Tools">
      <Tool name="Photos" icon={<Icons.Image />} label="Photos and videos" disabled={isPreviewing} onClick={onAddMedia} testId="tool-image" />
      <Tool name="Text" icon={<Icons.Text />} disabled={isPreviewing} onClick={() => openLibrary('text')} testId="tool-text" />
      <Tool name="Library" icon={<Icons.Library />} disabled={isPreviewing} onClick={() => openLibrary(hasOwnPhoneButton(libraryTab) ? 'media' : libraryTab)} testId="tool-library" />
      <Tool name="Elements" icon={<Icons.Shapes />} disabled={isPreviewing} onClick={() => openLibrary('shapes')} testId="tool-shapes" />
      <Tool name="Adjust" icon={<Icons.Adjust />} disabled={isPreviewing} onClick={togglePanel} opens="adjust" testId="tool-adjust" />
      <Tool name="More" icon={<Icons.More />} disabled={isPreviewing} onClick={() => setMore('create')} testId="tool-more" />
    </nav>
  )
}

const MORE_TABS = [
  { id: 'create', name: 'Create' },
  { id: 'timeline', name: 'Timeline' },
  { id: 'view', name: 'View' },
  { id: 'safe', name: 'Safe zones' },
] as const
type MoreTab = (typeof MORE_TABS)[number]['id']

/**
 * Everything that has its own button on larger screens but is rarely needed on a phone. A low tray in place of
 * the tools: the picture and the timeline stay in view above it, so the effect of each button can be seen.
 */
function MoreTray({ tab, onTab, onClose }: { tab: MoreTab; onTab: (tab: MoreTab) => void; onClose: () => void }) {
  const canvas = useCanvasStore()
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const scene = useProjectStore(selectActiveScene)
  const toggleMarker = useProjectStore((state) => state.toggleMarker)
  const updateScene = useProjectStore((state) => state.updateActiveScene)
  const { currentFrame, timelineScale, setTimelineScale, setFrame, startPreview } = useEditorStore()
  const marked = scene.markers.includes(currentFrame)
  const duration = scene.durationFrames
  const zoomTimeline = (factor: number) => setTimelineScale(clampScale(clampScale(timelineScale, duration) * factor, duration))
  const size = { width, height }
  const magnetic = useTimelineStore((state) => state.magnetic)
  const toggleMagnetic = useTimelineStore((state) => state.toggleMagnetic)
  const tabs = MORE_TABS.filter(({ id }) => id !== 'safe' || hasSafeZones(size))
  const shown = tabs.some(({ id }) => id === tab) ? tab : 'create'
  const trayRef = useRef<HTMLElement>(null)
  useSheetFocus(trayRef, true, { opener: '[data-testid="tool-more"]' })
  useEscape(onClose)

  return (
    <aside ref={trayRef} tabIndex={-1} className={styles.tray} aria-label="More" data-tray data-testid="more-tray">
      <header>
        <div role="tablist" aria-label="Kinds of tools">
          {tabs.map(({ id, name }) => (
            <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => onTab(id)} data-testid={`more-tab-${id}`}>
              {name}
            </button>
          ))}
        </div>
        <button type="button" className={styles.done} onClick={onClose} data-testid="more-done">
          Done
        </button>
      </header>
      <div key={shown} className={styles.row} role="tabpanel" aria-label={tabs.find(({ id }) => id === shown)?.name}>
        {shown === 'create' && (
          <>
            <Tool
              name="Auto edit"
              icon={<Icons.AutoEdit />}
              onClick={() => {
                onClose()
                setProjectDialog('auto-edit')
              }}
              testId="more-auto-edit"
            />
            <Tool
              name="Full preview"
              icon={<Icons.Play />}
              onClick={() => {
                onClose()
                startPreview()
              }}
              testId="more-preview"
            />
          </>
        )}
        {shown === 'timeline' && (
          <>
            <Tool name="Go to start" icon={<Icons.SkipBack />} onClick={() => setFrame(0, duration)} testId="more-start" />
            <Tool name={marked ? 'Remove marker' : 'Add marker'} icon={<Icons.Marker />} active={marked} onClick={() => toggleMarker(currentFrame)} testId="more-marker" />
            {scene.markers.length > 0 && <Tool name="Clear markers" icon={<Icons.Trash />} onClick={() => updateScene({ markers: [] })} testId="more-clear-markers" />}
            <Tool name="Keep clips joined" icon={<Icons.Joined />} toggled={magnetic} onClick={toggleMagnetic} testId="more-magnetic" />
            {gapsBetweenClips(scene, size).length > 0 && <Tool name="Close gaps" icon={<Icons.RippleDelete />} onClick={closeAllGaps} testId="more-close-gaps" />}
            <Tool name="Zoom in timeline" icon={<Icons.Widen />} onClick={() => zoomTimeline(1.6)} testId="more-timeline-in" />
            <Tool name="Zoom out timeline" icon={<Icons.Narrow />} onClick={() => zoomTimeline(1 / 1.6)} testId="more-timeline-out" />
          </>
        )}
        {shown === 'view' && (
          <>
            <Tool name="Snapping" icon={<Icons.Magnet />} toggled={canvas.snapEnabled} onClick={canvas.toggleSnap} testId="more-snapping" />
            <Tool name="Ghost frames" icon={<Icons.Onion />} toggled={canvas.onionSkin} onClick={canvas.toggleOnionSkin} testId="more-ghost" />
            <Tool name="Thirds" icon={<Icons.Thirds />} toggled={canvas.thirds} onClick={canvas.toggleThirds} testId="more-thirds" />
            <Tool name="Rulers" icon={<Icons.Ruler />} toggled={canvas.rulers} onClick={canvas.toggleRulers} testId="more-rulers" />
            <Tool name="Zoom in picture" icon={<Icons.Plus />} onClick={() => canvas.zoomBy(ZOOM_STEP, size)} testId="more-zoom-in" />
            <Tool name="Zoom out picture" icon={<Icons.Minus />} onClick={() => canvas.zoomBy(1 / ZOOM_STEP, size)} testId="more-zoom-out" />
          </>
        )}
        {shown === 'safe' &&
          SAFE_ZONES.map(({ id, label }) => (
            <Tool key={id} name={label} label={`Safe zone for ${label}`} icon={<Icons.SafeZone />} toggled={canvas.safeZone === id} onClick={() => canvas.setSafeZone(canvas.safeZone === id ? null : id)} testId={`more-safe-${id}`} />
          ))}
      </div>
    </aside>
  )
}

function useEscape(onEscape: () => void) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onEscape])
}

export function ToolSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const sheetRef = useRef<HTMLDivElement>(null)
  useSheetFocus(sheetRef, true, { trap: true })
  useEscape(onClose)
  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div ref={sheetRef} tabIndex={-1} className={styles.sheet} role="dialog" aria-modal="true" aria-label={title} data-testid="tool-sheet">
        <header>
          <strong>{title}</strong>
          <button type="button" onClick={onClose} data-testid="tool-sheet-done">
            Done
          </button>
        </header>
        {children}
      </div>
    </>
  )
}

interface ToolProps {
  name: string
  icon: ReactNode
  /** Spoken instead of the name, where the name is short for something. */
  label?: string
  active?: boolean
  /** For settings: shows On or Off under the name. */
  toggled?: boolean
  disabled?: boolean
  /** The panel it opens, so focus can come back here. */
  opens?: string
  onClick: () => void
  testId: string
}

export function Tool({ name, icon, label, active, toggled, disabled, opens, onClick, testId }: ToolProps) {
  return (
    <button type="button" className={styles.tool} aria-label={label} aria-pressed={toggled ?? active} data-active={active || toggled || undefined} disabled={disabled} onClick={onClick} data-opens={opens} data-testid={testId}>
      {icon}
      <span>{name}</span>
      {toggled !== undefined && <small>{toggled ? 'On' : 'Off'}</small>}
    </button>
  )
}
