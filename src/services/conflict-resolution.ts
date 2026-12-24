import { LIMITS } from '../engine/types'
import { useAuthStore } from '../stores/auth-store'
import { useProjectStore } from '../stores/project-store'
import { createId } from '../utils/id'
import { CloudError } from './cloud/cloud-backend'
import { getSyncedRepository } from './cloud/cloud-session'
import { openLoadedProject, saveNow } from './project-session'

export type ConflictChoice =
  /** Overwrite the cloud with the version on screen. */
  | 'mine'
  /** Discard this device's changes and open the cloud version. */
  | 'theirs'
  /** Keep the cloud version, and continue with this one as a separate project. */
  | 'both'

/** Applies the user's choice for the open project. Returns an error message, or null when done. */
export async function resolveConflict(choice: ConflictChoice): Promise<string | null> {
  const repository = getSyncedRepository()
  if (!repository) return 'Cloud sync is not available.'
  const { project } = useProjectStore.getState()
  try {
    if (choice === 'mine') {
      if (!(await repository.keepMine(project))) return useAuthStore.getState().syncError ?? 'Could not save to the cloud.'
    } else {
      const theirs = await repository.takeTheirs(project.id)
      if (choice === 'theirs') openLoadedProject(theirs, true)
      else {
        const suffix = ' (this device)'
        const name = `${project.name.slice(0, LIMITS.nameLength - suffix.length)}${suffix}`
        openLoadedProject({ ...project, id: createId(), name, updatedAt: new Date().toISOString() }, false)
        await saveNow()
      }
    }
    useAuthStore.getState().setConflict(null)
    return null
  } catch (error) {
    return error instanceof CloudError ? error.message : 'Something went wrong. Nothing was overwritten in the cloud.'
  }
}
