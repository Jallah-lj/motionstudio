import { z } from 'zod'

/**
 * Remembers which cloud version (its `updatedAt`) each project was last synced
 * with. If the cloud holds any other version at the next save, another device
 * changed it in the meantime.
 *
 * Values are read from storage once and then kept in memory, so a second tab
 * with the same project open is detected like a second device.
 */
export class SyncBaseStore {
  private readonly memory = new Map<string, string | null>()
  private readonly storage: Storage | null
  private readonly key: string

  constructor(storage: Storage | null = null, key = 'motionstudio.v1.sync-base') {
    this.storage = storage
    this.key = key
  }

  get(uid: string, projectId: string): string | null {
    const id = `${uid}/${projectId}`
    const known = this.memory.get(id)
    if (known !== undefined) return known
    const stored = this.read()[id] ?? null
    this.memory.set(id, stored)
    return stored
  }

  set(uid: string, projectId: string, updatedAt: string | null): void {
    const id = `${uid}/${projectId}`
    this.memory.set(id, updatedAt)
    const entries = this.read()
    if (updatedAt === null) delete entries[id]
    else entries[id] = updatedAt
    this.write(entries)
  }

  clearUser(uid: string): void {
    const isOwn = (id: string) => id.startsWith(`${uid}/`)
    for (const id of [...this.memory.keys()]) if (isOwn(id)) this.memory.delete(id)
    this.write(Object.fromEntries(Object.entries(this.read()).filter(([id]) => !isOwn(id))))
  }

  private read(): Record<string, string> {
    try {
      const parsed = z.record(z.string(), z.string().max(40)).safeParse(JSON.parse(this.storage?.getItem(this.key) ?? '{}'))
      return parsed.success ? parsed.data : {}
    } catch {
      return {}
    }
  }

  private write(entries: Record<string, string>): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify(entries))
    } catch {
      // Storage full or blocked: this session still detects conflicts from memory.
    }
  }
}
