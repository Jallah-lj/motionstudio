import { CircleHelp } from 'lucide-react'
import { openHelp } from '../../app/help-navigation'
import { MotionMark } from '../../motion-ai/MotionMark'
import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { getDesktop } from '../../services/desktop'
import { openProjectFile, saveProject, saveProjectAs } from '../../services/project-files'
import { useDesktopUpdate } from '../../hooks/useDesktopUpdate'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { isApplePhone } from '../../utils/download'
import { importProjectFile } from '../../services/project-session'
import { useEditorStore } from '../../stores/editor-store'
import { selectCanRedo, selectCanUndo, useProjectStore } from '../../stores/project-store'
import type { SaveStatus } from '../../stores/project-store'
import { formatClockTime } from '../../utils/format'
import { AccountMenu } from './AccountMenu'
import { ExportDialog } from './ExportDialog'
import { ShareDialog } from './ShareDialog'
import { ProjectMenu } from './ProjectMenu'
import { UpdateDialog } from './UpdateDialog'
import { Logo } from '../ui/Logo'
import { ThemeToggle } from '../ui/ThemeSwitch'
import styles from './TopBar.module.css'

const SAVE_LABELS: Record<SaveStatus, string> = {
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  error: 'Save failed',
}

export function TopBar() {
  const projectName = useProjectStore((state) => state.project.name)
  const renameProject = useProjectStore((state) => state.renameProject)
  const saveStatus = useProjectStore((state) => state.saveStatus)
  const lastSavedAt = useProjectStore((state) => state.lastSavedAt)
  const saveError = useProjectStore((state) => state.saveError)
  const canUndo = useProjectStore(selectCanUndo)
  const canRedo = useProjectStore(selectCanRedo)
  const undo = useProjectStore((state) => state.undo)
  const redo = useProjectStore((state) => state.redo)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const startPreview = useEditorStore((state) => state.startPreview)
  const stopPreview = useEditorStore((state) => state.stopPreview)
  const motionOpen = useEditorStore(state => state.motionOpen)
  const toggleMotion = useEditorStore(state => state.toggleMotion)
  const toggleRightPanel = useEditorStore((state) => state.toggleRightPanel)
  const rightPanelOpen = useEditorStore((state) => state.rightPanelOpen)
  const notify = useEditorStore((state) => state.notify)
  const setWelcomeOpen = useEditorStore((state) => state.setWelcomeOpen)
  const phone = usePhoneLayout()
  const updateVersion = useDesktopUpdate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [nameDraft, setNameDraft] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'export' | 'share' | 'update' | null>(null)

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const result = await importProjectFile(file)
    if (result.ok) notify('success', `Imported "${file.name}".`)
    else notify('error', `Import failed: ${result.error}`)
  }

  const commitName = (value: string) => {
    setNameDraft(null)
    renameProject(value)
  }

  const statusTitle = saveStatus === 'error' && saveError ? saveError : lastSavedAt ? `Last saved ${formatClockTime(lastSavedAt)}` : undefined

  return (
    <header className={styles.topBar}>
      <button type="button" className={styles.brand} onClick={() => setWelcomeOpen(true)} aria-label="Start screen" title="Start screen: your projects and templates">
        <span className={styles.logo} aria-hidden="true">
          <Logo size={26} />
        </span>
        <span className={styles.brandName}>MotionStudio</span>
      </button>

      <div className={styles.divider} />

      <input
        className={styles.projectName}
        value={nameDraft ?? projectName}
        maxLength={120}
        spellCheck={false}
        aria-label="Project name"
        data-testid="project-name"
        onChange={(event) => setNameDraft(event.target.value)}
        onBlur={(event) => commitName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setNameDraft(null)
            requestAnimationFrame(() => event.currentTarget?.blur())
          }
        }}
      />

      <span className={styles.saveStatus} data-status={saveStatus} title={statusTitle} data-testid="save-status" role="status">
        <span className={styles.saveDot} aria-hidden="true" />
        <span className={styles.saveLabel}>{SAVE_LABELS[saveStatus]}</span>
      </span>

      <div className={styles.spacer} />
      {!isPreviewing && (
        <button type="button" className={styles.motionButton} data-testid="motion-toggle" aria-label="Motion AI" aria-expanded={motionOpen} onClick={toggleMotion}>
          <MotionMark size={23} /><span>Motion </span>AI
        </button>
      )}

      {updateVersion && (
        <button
          type="button"
          className={styles.updateButton}
          onClick={() => setDialog('update')}
          title={`MotionStudio ${updateVersion} is ready to install`}
          data-testid="restart-to-update"
        >
          Restart to update
        </button>
      )}

      <div className={`${styles.group} ${styles.history}`}>
        <IconButton label="Undo (Ctrl+Z)" icon={<Icons.Undo />} disabled={!canUndo} onClick={undo} data-testid="undo" />
        <IconButton label="Redo (Ctrl+Shift+Z)" icon={<Icons.Redo />} disabled={!canRedo} onClick={redo} data-testid="redo" />
      </div>

      <div className={styles.divider} />

      <div className={styles.group}>
        <button type="button" className={`${styles.textButton} ${styles.wideOnly}`} onClick={() => setWelcomeOpen(true)} data-testid="new-project" title="New project">
          <Icons.File />
          <span className={styles.buttonLabel}>New</span>
        </button>
        <button type="button" className={`${styles.textButton} ${styles.wideOnly}`} onClick={() => void saveProject()} data-testid="save-project" title="Save (Ctrl+S)">
          <Icons.Save />
          <span className={styles.buttonLabel}>Save</span>
        </button>
        <ProjectMenu
          onImport={() => (getDesktop() ? void openProjectFile() : fileInputRef.current?.click())}
          onExport={() => void saveProjectAs()}
          onNew={() => setWelcomeOpen(true)}
          onShare={() => setDialog('share')}
        />
        <input
          ref={fileInputRef}
          type="file"
          // iPhones grey out files with an ending they don't know, so there the file is checked after choosing.
          accept={isApplePhone() ? undefined : '.json,.motionstudio,application/json'}
          hidden
          onChange={(event) => void handleImport(event)}
          data-testid="import-input"
        />
      </div>

      <div className={styles.divider} />

      <div className={`${styles.group} ${styles.actions}`}>
        <button type="button" className={`${styles.textButton} ${styles.wideOnly}`} onClick={() => setDialog('share')} data-testid="share-open" title="Share a view-only link">
          <Icons.Link />
          <span className={styles.buttonLabel}>Share</span>
        </button>

      <button
        type="button"
        className={styles.previewButton}
        data-active={isPreviewing || undefined}
        onClick={isPreviewing ? stopPreview : startPreview}
        data-testid="preview-toggle"
        aria-label={isPreviewing ? 'Stop preview' : 'Preview'}
        title={isPreviewing ? 'Stop preview (Esc)' : 'Preview animation'}
      >
        {isPreviewing ? <Icons.Stop /> : <Icons.Play />}
        <span className={styles.previewLabel}>{isPreviewing ? 'Stop' : 'Preview'}</span>
      </button>

      <button type="button" className={styles.exportButton} onClick={() => setDialog('export')} data-testid="export-open" aria-label="Export" title="Export as MP4, GIF or Lottie">
        <Icons.Download />
        <span className={styles.exportLabel}>Export</span>
      </button>
      </div>

      <div className={styles.divider} />

      <button type="button" className={styles.help} title="Help Center and problem reports" data-testid="editor-help" onClick={openHelp}>
        <CircleHelp size={17} /><span>Help</span>
      </button>
      {/* Phones have it under Projects, in Settings. */}
      {!phone && <ThemeToggle />}
      <AccountMenu />

      <IconButton
        label={motionOpen ? 'Show properties' : rightPanelOpen ? 'Hide side panel' : 'Show side panel'}
        icon={<Icons.Panel />}
        active={rightPanelOpen}
        onClick={toggleRightPanel}
        className={styles.panelToggle}
      />
      {dialog === 'update' && updateVersion && <UpdateDialog version={updateVersion} onClose={() => setDialog(null)} />}
      {dialog === 'export' && <ExportDialog onClose={() => setDialog(null)} />}
      {dialog === 'share' && <ShareDialog onClose={() => setDialog(null)} />}
    </header>
  )
}
