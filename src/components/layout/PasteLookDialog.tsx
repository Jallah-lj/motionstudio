import { lookTargets, partsFor, pasteLook, useCopyLookStore } from '../../services/copy-look'
import { Modal } from '../ui/Modal'
import styles from './PasteLookDialog.module.css'

/** Which parts of the copied look the selection gets. */
export function PasteLookDialog() {
  const { source, chosen, open, setOpen, toggle } = useCopyLookStore()
  if (!open || !source) return null
  const targets = lookTargets()
  const parts = partsFor(source, targets)
  const name = source.kind === 'layer' ? source.layer.name : source.clip.name
  const none = !parts.some(({ id }) => chosen[id])
  return (
    <Modal title="Paste the look" onClose={() => setOpen(false)} testId="paste-look">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          pasteLook()
        }}
      >
        <p>
          From <strong>{name}</strong> to {targets.length === 1 ? <strong>{targets[0].name}</strong> : `${targets.length} selected items`}
        </p>
        <div className={styles.parts}>
          {parts.map(({ id, label, hint }) => (
            <label key={id}>
              <input type="checkbox" checked={chosen[id]} onChange={() => toggle(id)} data-testid={`look-${id}`} />
              <span>
                {label}
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>
        <footer>
          <button type="button" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button type="submit" className={styles.primary} disabled={none} data-testid="paste-look-confirm">
            Paste
          </button>
        </footer>
      </form>
    </Modal>
  )
}
