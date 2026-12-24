/** Contract between the desktop shell and the web app. Types only: imported by both sides. */

export interface OpenedFile {
  /** Refers to the chosen file in later calls; the page never sees or sends paths. */
  token: string
  name: string
  /** Where the page can read the file's contents, once it has been opened. */
  url: string
  size: number
  /** Project this file was last opened as or saved from, if any. */
  projectId: string | null
}

export type OpenResult = { status: 'opened'; file: OpenedFile } | { status: 'none' } | { status: 'error'; error: string }

/** Saving is done in steps so that projects of any size can be written. */
export type StartSaveResult = { status: 'ready'; token: string } | { status: 'none' } | { status: 'error'; error: string }

export type SaveResult =
  | { status: 'saved'; name: string }
  | { status: 'error'; error: string }

/** `flush` asks the page to save everything before the window closes; `updateReady` that a new version can be installed. */
export type DesktopCommand = 'new' | 'open' | 'save' | 'saveAs' | 'openPending' | 'flush' | 'updateReady'

export interface DesktopBridge {
  /** Lets the user pick a project file. */
  openFile: () => Promise<OpenResult>
  /** The file the app was started with (e.g. by double-clicking it), once. */
  takePendingFile: () => Promise<OpenResult>
  /** Makes later saves of the project go to the opened file. */
  linkFile: (token: string, projectId: string) => Promise<void>
  /** Starts writing the project's file; asks for one when `saveAs` is set. 'none': dialog closed, or no file yet. */
  startSave: (projectId: string, suggestedName: string, saveAs: boolean) => Promise<StartSaveResult>
  /** Adds the next piece. Resolves to an error message, after which the save is over, or null. */
  writeChunk: (token: string, data: Uint8Array) => Promise<string | null>
  /** Puts the finished file in place of the old one. Until then the old one is untouched. */
  finishSave: (token: string) => Promise<SaveResult>
  cancelSave: (token: string) => Promise<void>
  /** Answers the `flush` command. */
  flushed: () => void
  /** Version that is downloaded and waiting for a restart, if any. */
  getReadyUpdate: () => Promise<string | null>
  /** Saves, installs the waiting update and reopens the app. */
  restartToUpdate: () => void
  /** Returns a function that stops listening. */
  onCommand: (listener: (command: DesktopCommand) => void) => () => void
}
