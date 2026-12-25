import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { IMAGE_ACCEPT_ATTRIBUTE } from '../../services/image-import'

interface PhotoButtonProps {
  className: string
  multiple?: boolean
  onFiles: (files: File[]) => Promise<void>
  testId: string
  children: ReactNode
}

/** A button that lets the user choose photos. */
export function PhotoButton({ className, multiple, onFiles, testId, children }: PhotoButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button type="button" className={className} style={{ width: '100%' }} disabled={busy} onClick={() => inputRef.current?.click()} data-testid={testId}>
        {children}
      </button>
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={multiple}
        accept={IMAGE_ACCEPT_ATTRIBUTE}
        data-testid={`${testId}-files`}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length === 0) return
          setBusy(true)
          void onFiles(files).finally(() => setBusy(false))
        }}
      />
    </>
  )
}
