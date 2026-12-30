import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { hasSafeZones, SAFE_ZONES } from '../../engine/safe-zones'
import { gapsBetweenClips } from '../../engine/ripple-operations'
import { closeAllGaps, rippleDeleteSelection } from '../../services/clip-editing'
import { CircleHelp } from 'lucide-react'
import { openHelp } from '../../app/help-navigation'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { useSelectionStore } from '../../stores/selection-store'
import { useTimelineStore } from '../../stores/timeline-store'
import { ZOOM_STEP } from '../../editor/canvas/zoom-step'
import { useAuthStore } from '../../stores/auth-store'
import { useCanvasStore } from '../../stores/canvas-store'
import { useEditorStore } from '../../stores/editor-store'
import type { ToolId } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './PhoneToolbar.module.css'
import { ShapeGrid } from './ShapeGrid'
import { clampScale } from './timeline-scale'

type Sheet = 'shapes' | 'more' | null

/** The tools on phones: the most used ones first, each with its name under it. */
export function PhoneToolbar({ onAddMedia }: { onAddMedia: () => void }) {
  const activeTool = useEditorStore((state) => state.activeTool)
  const setTool = useEditorStore((state) => state.setTool)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const setLibraryOpen = useEditorStore((state) => state.setLibraryOpen)
  const togglePanel = useEditorStore((state) => state.toggleRightPanel)
  const [sheet, setSheet] = useState<Sheet>(null)
  const close = () => setSheet(null)
  /** Choosing a tool again puts it away. */
  const choose = (tool: ToolId) => {
    setTool(activeTool === tool ? 'select' : tool)
    close()
  }
  const shapeActive = activeTool === 'rectangle' || activeTool === 'circle'

  return (
    <nav className={styles.toolbar} aria-label="Tools">
      <Tool name="Photos" icon={<Icons.Image />} label="Photos and videos" disabled={isPreviewing} onClick={onAddMedia} testId="tool-image" />
      <Tool name="Text" icon={<Icons.Text />} active={activeTool === 'text'} disabled={isPreviewing} onClick={() => choose('text')} testId="tool-text" />
      <Tool name="Library" icon={<Icons.Library />} disabled={isPreviewing} onClick={() => setLibraryOpen(true)} testId="tool-library" />
      <Tool name="Shapes" icon={<Icons.Shapes />} active={shapeActive} disabled={isPreviewing} onClick={() => (shapeActive ? setTool('select') : setSheet('shapes'))} testId="tool-shapes" />
      <Tool name="Adjust" icon={<Icons.Adjust />} disabled={isPreviewing} onClick={togglePanel} opens="adjust" testId="tool-adjust" />
      <Tool name="More" icon={<Icons.More />} disabled={isPreviewing} onClick={() => setSheet('more')} testId="tool-more" />
      <Tool name="Help" icon={<CircleHelp />} disabled={isPreviewing} onClick={openHelp} testId="phone-help" />
      {sheet === 'shapes' && (
        <ToolSheet title="Shapes" onClose={close} below={<ShapeGrid onAdded={close} />}>
          <div className={styles.grid}>
          <Tool name="Draw rectangle" icon={<Icons.Rectangle />} onClick={() => choose('rectangle')} testId="tool-rectangle" />
          <Tool name="Draw circle" icon={<Icons.Circle />} onClick={() => choose('circle')} testId="tool-circle" />
          </div>
        </ToolSheet>
      )}
      {sheet === 'more' && <MoreSheet onClose={close} />}
    </nav>
  )
}

/** Everything that has its own button on larger screens but is rarely needed on a phone. */
function MoreSheet({ onClose }: { onClose: () => void }) {
  const canvas = useCanvasStore()
  const canReport = useAuthStore((state) => state.status !== 'disabled')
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
  const hasSelection = useSelectionStore((state) => state.selectedIds.length > 0 || state.selectedAudioId !== null)
  const magnetic = useTimelineStore((state) => state.magnetic)
  const toggleMagnetic = useTimelineStore((state) => state.toggleMagnetic)

  return (
    <ToolSheet title="More" onClose={onClose}>
      <ToolGroup title="Create">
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
      </ToolGroup>
      <ToolGroup title="Timeline">
      <Tool name="Go to start" icon={<Icons.SkipBack />} onClick={() => setFrame(0, duration)} testId="more-start" />
      <Tool name={marked ? 'Remove marker' : 'Add marker'} icon={<Icons.Marker />} active={marked} onClick={() => toggleMarker(currentFrame)} testId="more-marker" />
      {scene.markers.length > 0 && <Tool name="Clear markers" icon={<Icons.Trash />} onClick={() => updateScene({ markers: [] })} testId="more-clear-markers" />}
      <Tool name="Keep clips joined" icon={<Icons.Joined />} toggled={magnetic} onClick={toggleMagnetic} testId="more-magnetic" />
      {hasSelection && <Tool name="Delete and close up" icon={<Icons.RippleDelete />} onClick={rippleDeleteSelection} testId="more-ripple-delete" />}
      {gapsBetweenClips(scene, size).length > 0 && <Tool name="Close gaps" icon={<Icons.RippleDelete />} onClick={closeAllGaps} testId="more-close-gaps" />}
      <Tool name="Zoom in timeline" icon={<Icons.Widen />} onClick={() => zoomTimeline(1.6)} testId="more-timeline-in" />
      <Tool name="Zoom out timeline" icon={<Icons.Narrow />} onClick={() => zoomTimeline(1 / 1.6)} testId="more-timeline-out" />
      </ToolGroup>
      <ToolGroup title="View">
      <Tool name="Snapping" icon={<Icons.Magnet />} toggled={canvas.snapEnabled} onClick={canvas.toggleSnap} testId="more-snapping" />
      <Tool name="Ghost frames" icon={<Icons.Onion />} toggled={canvas.onionSkin} onClick={canvas.toggleOnionSkin} testId="more-ghost" />
      <Tool name="Thirds" icon={<Icons.Thirds />} toggled={canvas.thirds} onClick={canvas.toggleThirds} testId="more-thirds" />
      <Tool name="Rulers" icon={<Icons.Ruler />} toggled={canvas.rulers} onClick={canvas.toggleRulers} testId="more-rulers" />
      <Tool name="Zoom in picture" icon={<Icons.Plus />} onClick={() => canvas.zoomBy(ZOOM_STEP, size)} testId="more-zoom-in" />
      <Tool name="Zoom out picture" icon={<Icons.Minus />} onClick={() => canvas.zoomBy(1 / ZOOM_STEP, size)} testId="more-zoom-out" />
      </ToolGroup>
      {hasSafeZones(size) && (
        <ToolGroup title="Safe zones">
          {SAFE_ZONES.map(({ id, label }) => (
          <Tool key={id} name={label} label={`Safe zone for ${label}`} icon={<Icons.SafeZone />} toggled={canvas.safeZone === id} onClick={() => canvas.setSafeZone(canvas.safeZone === id ? null : id)} testId={`more-safe-${id}`} />
        ))}
        </ToolGroup>
      )}
      {canReport && (
        <ToolGroup title="Help">
        <Tool
          name="Report a problem"
          icon={<Icons.Report />}
          onClick={() => {
            onClose()
            setProjectDialog('report')
          }}
          testId="more-report"
        />
        </ToolGroup>
      )}
    </ToolSheet>
  )
}

/** Tools that belong together, under their own heading. */
function ToolGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group} aria-label={title}>
      <h3>{title}</h3>
      <div className={styles.grid}>{children}</div>
    </section>
  )
}

export function ToolSheet({ title, onClose, children, below }: { title: string; onClose: () => void; children: ReactNode; below?: ReactNode }) {
  const sheetRef = useRef<HTMLDivElement>(null)
  useSheetFocus(sheetRef, true, { trap: true })
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])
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
        {below && <div className={styles.below}>{below}</div>}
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
