import { useAutoEditStore } from '../../stores/auto-edit-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import styles from './AutoEditDialog.module.css'

/** Over a video that Auto edit just made: the way back to the same pictures. */
export function AutoEditAgain() {
  const projectId = useProjectStore((state) => state.project.id)
  const offered = useAutoEditStore((state) => !state.offerHidden && state.items.length > 0 && state.made.some((made) => made.projectId === projectId))
  const hide = useAutoEditStore((state) => state.hideOffer)
  const busy = useEditorStore((state) => state.isPreviewing || state.welcomeOpen)
  const setDialog = useEditorStore((state) => state.setProjectDialog)
  if (!offered || busy) return null
  return (
    <div className={styles.again} data-testid="auto-edit-again">
      <button type="button" onClick={() => setDialog('auto-edit')} data-testid="auto-edit-again-open">
        <Icons.AutoEdit />
        Try another style
      </button>
      <button type="button" onClick={hide} aria-label="Hide this">
        <Icons.Close />
      </button>
    </div>
  )
}
