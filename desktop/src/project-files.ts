import { randomUUID } from 'node:crypto'
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import type { OpenResult, SaveResult } from './bridge.js'

export const PROJECT_EXTENSION = 'motionstudio'
/** Same limit as the editor (MAX_SERIALIZED_BYTES), allowing for multi-byte text. */
const MAX_FILE_BYTES = 60 * 1024 * 1024
const MAX_LINKS = 500
const PROJECT_ID = /^[A-Za-z0-9_-]{1,64}$/

export function isProjectPath(path: string): boolean {
  return [`.${PROJECT_EXTENSION}`, '.json'].includes(extname(path).toLowerCase())
}

/** Replaces a file in one step, so a crash or full disk can't leave half a project. */
async function writeAtomically(path: string, text: string): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, text, { encoding: 'utf8', flush: true })
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

function describe(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'ENOENT') return 'The file or its folder no longer exists.'
  if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY') return 'Windows denied access to the file. It may be read-only or open in another program.'
  if (code === 'ENOSPC') return 'The disk is full.'
  return 'The file could not be accessed.'
}

/**
 * Reads and writes project files the user chose, and remembers which file
 * belongs to which project. Paths stay in the main process: the page only
 * handles tokens and project ids.
 */
export class ProjectFiles {
  private readonly opened = new Map<string, string>()
  private links: Map<string, string> | null = null
  private readonly linksPath: string

  constructor(linksPath: string) {
    this.linksPath = linksPath
  }

  async open(path: string): Promise<OpenResult> {
    try {
      if (!isProjectPath(path)) return { status: 'error', error: `Choose a .${PROJECT_EXTENSION} or .json project file.` }
      if ((await stat(path)).size > MAX_FILE_BYTES) return { status: 'error', error: 'The file is too large to be a MotionStudio project.' }
      const text = await readFile(path, 'utf8')
      const token = randomUUID()
      const fullPath = resolve(path)
      this.opened.set(token, fullPath)
      const projectId = [...(await this.readLinks())].find(([, linked]) => linked.toLowerCase() === fullPath.toLowerCase())?.[0] ?? null
      return { status: 'opened', file: { token, name: basename(path), text, projectId } }
    } catch (error) {
      return { status: 'error', error: describe(error) }
    }
  }

  async link(token: unknown, projectId: unknown): Promise<void> {
    const path = typeof token === 'string' ? this.opened.get(token) : undefined
    if (!path || typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return
    this.opened.delete(token as string)
    await this.remember(projectId, path)
  }

  async pathOf(projectId: string): Promise<string | null> {
    return (await this.readLinks()).get(projectId) ?? null
  }

  async save(projectId: unknown, path: string, text: unknown): Promise<SaveResult> {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId) || typeof text !== 'string' || Buffer.byteLength(text) > MAX_FILE_BYTES) {
      return { status: 'error', error: 'The project could not be saved to a file.' }
    }
    try {
      await writeAtomically(path, text)
      await this.remember(projectId, resolve(path))
      return { status: 'saved', name: basename(path) }
    } catch (error) {
      return { status: 'error', error: describe(error) }
    }
  }

  private async readLinks(): Promise<Map<string, string>> {
    if (this.links) return this.links
    let entries: [string, string][] = []
    try {
      const parsed: unknown = JSON.parse(await readFile(this.linksPath, 'utf8'))
      if (typeof parsed === 'object' && parsed !== null) {
        entries = Object.entries(parsed).filter((entry): entry is [string, string] => PROJECT_ID.test(entry[0]) && typeof entry[1] === 'string' && isProjectPath(entry[1]))
      }
    } catch {
      // First run, or a damaged list: projects are simply not linked to files yet.
    }
    this.links ??= new Map(entries)
    return this.links
  }

  /** One file per project and one project per file; the oldest links are dropped first. */
  private async remember(projectId: string, path: string): Promise<void> {
    const links = await this.readLinks()
    for (const [id, linked] of links) if (id === projectId || linked.toLowerCase() === path.toLowerCase()) links.delete(id)
    links.set(projectId, path)
    for (const id of [...links.keys()].slice(0, Math.max(0, links.size - MAX_LINKS))) links.delete(id)
    await writeAtomically(this.linksPath, JSON.stringify(Object.fromEntries(links))).catch((error: unknown) => console.warn('Could not remember the project file', error))
  }
}
