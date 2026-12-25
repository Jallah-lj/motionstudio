import { useRef } from 'react'
import { AutoEditAgain } from '../components/layout/AutoEditAgain'
import { AutoEditDialog } from '../components/layout/AutoEditDialog'
import { ReportDialog } from '../components/layout/ReportDialog'
import { ResizeDialog } from '../components/layout/ResizeDialog'
import { useEditorStore } from '../stores/editor-store'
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
import { AnimationCanvas } from '../editor/canvas/AnimationCanvas'
import { useDesktopCommands } from '../hooks/useDesktopCommands'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { usePanelSizes } from '../hooks/usePanelSizes'
import { usePlayback } from '../hooks/usePlayback'
import { useSelectionPruning } from '../hooks/useSelectionPruning'
import styles from './EditorPage.module.css'

/** Desktop-style editor shell: top bar, tools, canvas, inspector and timeline. */
export function EditorPage() {
  useKeyboardShortcuts()
  useDesktopCommands()
  usePlayback()
  useSelectionPruning()
  const shellRef = useRef<HTMLDivElement>(null)
  usePanelSizes(shellRef)

  return (
    <div ref={shellRef} className={styles.shell} data-testid="editor">
      <div className={styles.top}>
        <TopBar />
        <TopNotice />
      </div>
      <div className={styles.left}>
        <LeftToolbar />
      </div>
      <div className={styles.library}>
        <LibraryPanel />
      </div>
      <main className={styles.center} aria-label="Canvas">
        <AnimationCanvas />
        <AutoEditAgain />
      </main>
      <div className={styles.right}>
        <RightPropertiesPanel />
      </div>
      <div className={styles.bottom}>
        <BottomTimeline />
        <PanelResizer size="timelineHeight" edge="top" label="Resize the timeline" />
      </div>
      <div className={styles.selection}>
        <SelectionBar />
      </div>
      <TextSheet />
      <Notifications />
      <WelcomeDialog />
      <ProjectDialog />
      <AuthDialog />
      <ConflictDialog />
    </div>
  )
}

function ProjectDialog() {
  const dialog = useEditorStore((state) => state.projectDialog)
  const setDialog = useEditorStore((state) => state.setProjectDialog)
  const close = () => setDialog(null)
  if (dialog === 'auto-edit') return <AutoEditDialog onClose={close} />
  if (dialog === 'report') return <ReportDialog onClose={close} />
  if (dialog === 'install') return <InstallDialog onClose={close} />
  return dialog === 'resize' ? <ResizeDialog onClose={close} /> : null
}
