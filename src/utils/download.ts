/** iPhones and iPads. iPads call themselves Macs, but no Mac has a touch screen. */
export function isApplePhone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

export function isPhone(): boolean {
  return isApplePhone() || navigator.userAgent.includes('Android')
}

/** Saves a Blob as a file via a temporary object URL (no data leaves the browser). */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Phones can take a while to start reading a large file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * True when files go through the phone's own save screen. Home screen apps on iPhone
 * can't download, and only that screen can put a video in Photos.
 */
export function savesByShareSheet(file: File): boolean {
  return isApplePhone() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
}

/**
 * Saves a file to the device. On iPhone it must be called directly from a tap.
 * False means the user closed the save screen without choosing anything.
 */
export async function saveFile(file: File): Promise<boolean> {
  if (!savesByShareSheet(file)) {
    downloadBlob(file, file.name)
    return true
  }
  try {
    await navigator.share({ files: [file] })
    return true
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false
    downloadBlob(file, file.name)
    return true
  }
}
