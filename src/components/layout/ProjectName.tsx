import { useEffect, useRef, useState } from 'react'
import { useProjectStore } from '../../stores/project-store'

/** The name of the open project, to change it. */
export function ProjectName({ className }: { className?: string }) {
  const name = useProjectStore((state) => state.project.name)
  const [draft, setDraft] = useState<string | null>(null)
  const typed = useRef<string | null>(null)
  const write = (value: string | null) => {
    typed.current = value
    setDraft(value)
  }

  // A menu around it can close before the field loses the focus. What was typed still counts.
  useEffect(
    () => () => {
      if (typed.current !== null) useProjectStore.getState().renameProject(typed.current)
    },
    [],
  )

  return (
    <input
      className={className}
      value={draft ?? name}
      maxLength={120}
      spellCheck={false}
      aria-label="Project name"
      enterKeyHint="done"
      data-testid="project-name"
      onChange={(event) => write(event.target.value)}
      onBlur={(event) => {
        write(null)
        useProjectStore.getState().renameProject(event.target.value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          const field = event.currentTarget
          write(null)
          requestAnimationFrame(() => field.blur())
        }
      }}
    />
  )
}
