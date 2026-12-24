/** Contract between the desktop shell and the web app. Types only: imported by both sides. */

export interface OpenedFile {
  /** Refers to the chosen file in later calls; the page never sees or sends paths. */
  token: string
  name: string
  text: string
  /** Project this file was last opened as or saved from, if any. */
  projectId: string | null
}

export type OpenResult = { status: 'opened'; file: OpenedFile } | { status: 'none' } | { status: 'error'; error: string }

export type SaveResult =
  | { status: 'saved'; name: string }
  /** The user closed the dialog, or the project has no file yet and `saveAs` was false. */
  | { status: 'none' }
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
  /** Writes the project to its file; asks for one when `saveAs` is set. */
  saveFile: (projectId: string, suggestedName: string, text: string, saveAs: boolean) => Promise<SaveResult>
  /** Answers the `flush` command. */
  flushed: () => void
  /** Version that is downloaded and waiting for a restart, if any. */
  getReadyUpdate: () => Promise<string | null>
  /** Saves, installs the waiting update and reopens the app. */
  restartToUpdate: () => void
  /** Returns a function that stops listening. */
  onCommand: (listener: (command: DesktopCommand) => void) => () => void
}
