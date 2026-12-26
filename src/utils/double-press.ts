import { useCallback, useRef } from 'react'

interface Press {
  timeStamp: number
  clientX: number
  clientY: number
}

/** Tells whether a press is the second of a double-click or double-tap. Pointer events don't count presses themselves. */
export function useDoublePress(): (event: Press) => boolean {
  const last = useRef<Press | null>(null)
  return useCallback(({ timeStamp, clientX, clientY }) => {
    const before = last.current
    const second = before !== null && timeStamp - before.timeStamp < 450 && Math.hypot(clientX - before.clientX, clientY - before.clientY) < 12
    last.current = second ? null : { timeStamp, clientX, clientY }
    return second
  }, [])
}
