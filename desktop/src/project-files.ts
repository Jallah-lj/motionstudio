import { randomUUID } from 'node:crypto'
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import type { OpenResult, SaveResult, StartSaveResult } from './bridge.js'

export const PROJECT_EXTENSION = 'motionstudio'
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
  private readonly saves = new Map<string, { projectId: string; path: string; temporary: string; file: FileHandle }>()
  private readonly linksPath: string
  private readonly baseUrl: string

  /** Opened files are served to the page under `baseUrl` followed by their token. */
  constructor(linksPath: string, baseUrl: string) {
    this.linksPath = linksPath
    this.baseUrl = baseUrl
  }

  async open(path: string): Promise<OpenResult> {
    try {
      if (!isProjectPath(path)) return { status: 'error', error: `Choose a .${PROJECT_EXTENSION} or .json project file.` }
      const { size } = await stat(path)
      const token = randomUUID()
      const fullPath = resolve(path)
      this.opened.set(token, fullPath)
      const projectId = [...(await this.readLinks())].find(([, linked]) => linked.toLowerCase() === fullPath.toLowerCase())?.[0] ?? null
      return { status: 'opened', file: { token, name: basename(path), url: this.baseUrl + token, size, projectId } }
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

  /** Streams a file the user opened. */
  async serve(token: string): Promise<Response> {
    const path = this.opened.get(token)
    if (!path) return new Response('Not found', { status: 404 })
    try {
      const file = await open(path)
      return new Response(file.readableWebStream({ autoClose: true }) as ReadableStream, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  }

  /** The new contents go to a temporary file first, so a crash or full disk can't leave half a project. */
  async startSave(projectId: unknown, path: string): Promise<StartSaveResult> {
    if (typeof projectId !== 'string' || !PROJECT_ID.test(projectId)) return { status: 'error', error: 'The project could not be saved to a file.' }
    const token = randomUUID()
    const temporary = `${path}.${token}.tmp`
    try {
      this.saves.set(token, { projectId, path, temporary, file: await open(temporary, 'wx') })
      return { status: 'ready', token }
    } catch (error) {
      return { status: 'error', error: describe(error) }
    }
  }

  async writeChunk(token: unknown, data: unknown): Promise<string | null> {
    const save = this.saves.get(token as string)
    if (!save || !(data instanceof Uint8Array)) return 'The project could not be saved to a file.'
    try {
      await save.file.writeFile(data)
      return null
    } catch (error) {
      await this.cancelSave(token)
      return describe(error)
    }
  }

  async finishSave(token: unknown): Promise<SaveResult> {
    const save = this.saves.get(token as string)
    if (!save) return { status: 'error', error: 'The project could not be saved to a file.' }
    try {
      await save.file.sync()
      await save.file.close()
      await rename(save.temporary, save.path)
      this.saves.delete(token as string)
      await this.remember(save.projectId, resolve(save.path))
      return { status: 'saved', name: basename(save.path) }
    } catch (error) {
      await this.cancelSave(token)
      return { status: 'error', error: describe(error) }
    }
  }

  async cancelSave(token: unknown): Promise<void> {
    const save = this.saves.get(token as string)
    if (!save) return
    this.saves.delete(token as string)
    await save.file.close().catch(() => undefined)
    await rm(save.temporary, { force: true })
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
