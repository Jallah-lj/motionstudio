import { Maximize2, Minimize2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AutoEditAgain } from '../components/layout/AutoEditAgain'
import { AutoEditDialog } from '../components/layout/AutoEditDialog'
import { ProductionDialog } from '../components/layout/ProductionDialog'
import { RecordDialog } from '../components/layout/RecordDialog'
import { ScriptDialog } from '../components/layout/ScriptDialog'
import { PasteLookDialog } from '../components/layout/PasteLookDialog'
import { SettingsDialog } from '../components/layout/SettingsDialog'
import { ReportDialog } from '../components/layout/ReportDialog'
import { ResizeDialog } from '../components/layout/ResizeDialog'
import { useEditorStore } from '../stores/editor-store'
import { useCanvasStore } from '../stores/canvas-store'
import { BottomTimeline } from '../components/layout/BottomTimeline'
import { LeftToolbar } from '../components/layout/LeftToolbar'
import { AuthDialog } from '../components/layout/AuthDialog'
import { ConflictDialog } from '../components/layout/ConflictDialog'
import { InstallDialog } from '../components/layout/InstallDialog'
import { LibraryPanel } from '../components/layout/LibraryPanel'
import { Notifications } from '../components/layout/Notifications'
import { TopNotice } from '../components/layout/PhoneTips'
import { RightPropertiesPanel } from '../components/layout/RightPropertiesPanel'
import { SelectionBar, TextSheet } from '../components/layout/TouchEditing'
import { TopBar } from '../components/layout/TopBar'
import { WelcomeDialog } from '../components/layout/WelcomeDialog'
import { PanelResizer } from '../components/ui/PanelResizer'
import { MotionPanel } from '../motion-ai/MotionPanel'
import { useProjectStore } from '../stores/project-store'
import { AnimationCanvas } from '../editor/canvas/AnimationCanvas'
import { useDesktopCommands } from '../hooks/useDesktopCommands'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { usePanelSizes } from '../hooks/usePanelSizes'
import { usePlayback } from '../hooks/usePlayback'
import { useSelectionPruning } from '../hooks/useSelectionPruning'
import { HelpCenter } from './HelpCenter'
import { useHelpOpen } from './help-navigation'
import styles from './EditorPage.module.css'

/** Desktop-style editor shell: top bar, tools, canvas, inspector and timeline. */
export function EditorPage() {
  useKeyboardShortcuts()
  useDesktopCommands()
  usePlayback()
  useSelectionPruning()
  const shellRef = useRef<HTMLDivElement>(null)
  usePanelSizes(shellRef)
  const helpOpen = useHelpOpen()
  const motionOpen = useEditorStore(state => state.motionOpen)
  const projectId = useProjectStore(state => state.project.id)
  const rulers = useCanvasStore((state) => state.rulers)
  const [focus, setFocus] = useState<'canvas' | 'timeline' | null>(null)
  useEffect(() => {
    if (!focus) return
    const exit = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || useEditorStore.getState().isPreviewing || document.querySelector('[role=dialog]') || (event.target instanceof HTMLElement && event.target.matches('input,textarea,select'))) return
      event.stopPropagation()
      setFocus(null)
    }
    window.addEventListener('keydown', exit, true)
    return () => window.removeEventListener('keydown', exit, true)
  }, [focus])
  const canvasLabel = focus === 'canvas' ? 'Restore workspace' : 'Maximize canvas'

  return (<>
    <div inert={helpOpen} ref={shellRef} className={styles.shell} data-motion={motionOpen || undefined} data-focus={focus ?? undefined} data-rulers={rulers || undefined} data-testid="editor">
      <div className={styles.top}>
        <TopBar />
        {!motionOpen && <TopNotice />}
      </div>
      <div className={styles.left}>
        <LeftToolbar />
      </div>
      <div className={styles.library}>
        <LibraryPanel />
      </div>
      <main className={styles.center} aria-label="Canvas">
        <AnimationCanvas />
        <button type="button" className={styles.focusCanvas} title={canvasLabel} aria-label={canvasLabel} aria-pressed={focus === 'canvas'} data-testid="focus-canvas" onClick={() => setFocus(focus === 'canvas' ? null : 'canvas')}>
          {focus === 'canvas' ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          <span>{focus === 'canvas' ? 'Back' : 'Focus'}</span>
        </button>
        <AutoEditAgain />
      </main>
      <div className={styles.right}>
        {motionOpen ? <MotionPanel key={projectId} /> : <RightPropertiesPanel />}
      </div>
      <div className={styles.bottom}>
        <BottomTimeline expanded={focus === 'timeline'} onExpand={() => setFocus(focus === 'timeline' ? null : 'timeline')} />
        <PanelResizer size="timelineHeight" edge="top" label="Resize the timeline" />
      </div>
      <div className={styles.selection}>
        <SelectionBar />
      </div>
      <TextSheet />
      <Notifications />
      <WelcomeDialog />
      <ProjectDialog />
      <PasteLookDialog />
      <AuthDialog />
      <ConflictDialog />
    </div>
    {helpOpen && <HelpCenter />}
  </>)
}

function ProjectDialog() {
  const dialog = useEditorStore((state) => state.projectDialog)
  const setDialog = useEditorStore((state) => state.setProjectDialog)
  const close = () => setDialog(null)
  if (dialog === 'auto-edit') return <AutoEditDialog onClose={close} />
  if (dialog === 'production') return <ProductionDialog onClose={close} />
  if (dialog === 'script') return <ScriptDialog onClose={close} />
  if (dialog === 'record') return <RecordDialog onClose={close} />
  if (dialog === 'settings') return <SettingsDialog onClose={close} />
  if (dialog === 'report') return <ReportDialog onClose={close} />
  if (dialog === 'install') return <InstallDialog onClose={close} />
  return dialog === 'resize' ? <ResizeDialog onClose={close} /> : null
}
