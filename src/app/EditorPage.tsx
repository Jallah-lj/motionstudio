import { useRef } from 'react'
import { BottomTimeline } from '../components/layout/BottomTimeline'
import { LeftToolbar } from '../components/layout/LeftToolbar'
import { AuthDialog } from '../components/layout/AuthDialog'
import { ConflictDialog } from '../components/layout/ConflictDialog'
import { LibraryPanel } from '../components/layout/LibraryPanel'
import { Notifications } from '../components/layout/Notifications'
import { RightPropertiesPanel } from '../components/layout/RightPropertiesPanel'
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
      </div>
      <div className={styles.left}>
        <LeftToolbar />
      </div>
      <div className={styles.library}>
        <LibraryPanel />
      </div>
      <main className={styles.center} aria-label="Canvas">
        <AnimationCanvas />
      </main>
      <div className={styles.right}>
        <RightPropertiesPanel />
      </div>
      <div className={styles.bottom}>
        <BottomTimeline />
        <PanelResizer size="timelineHeight" edge="top" label="Resize the timeline" />
      </div>
      <Notifications />
      <WelcomeDialog />
      <AuthDialog />
      <ConflictDialog />
    </div>
  )
}
