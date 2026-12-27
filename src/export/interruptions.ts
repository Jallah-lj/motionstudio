/** After coming back, this long without any progress means the phone has thrown the encoder away. */
const STALL_MS = 8000

export class StalledError extends Error {
  constructor() {
    super('The phone stopped the export while the screen was off.')
    this.name = 'StalledError'
  }
}

export interface InterruptionWatch {
  /** How often the page was hidden: the screen turned off or another app came to the front. */
  readonly departures: number
  /** Passes a step's result on, unless the step never answers after an interruption. */
  guard<T>(step: Promise<T>): Promise<T>
  /** Waits until the page is on screen again. */
  whenVisible(signal: AbortSignal): Promise<void>
  close(): void
}

/**
 * Phones freeze a page when the screen turns off, and take its video encoder
 * and decoders away. Those then report an error or simply never answer. This
 * notices both, so an export can go on from the last finished part. It also
 * keeps the screen on for as long as the phone allows it.
 */
export function watchInterruptions(): InterruptionWatch {
  let departures = document.hidden ? 1 : 0
  let steps = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let lock: WakeLockSentinel | null = null
  let closed = false
  const waiting = new Set<(error: Error) => void>()

  /** The phone releases the lock whenever the page is hidden, so it is asked for again each time. */
  const stayAwake = async () => {
    try {
      const next = await navigator.wakeLock.request('screen')
      if (closed) await next.release()
      else lock = next
    } catch {
      // Not supported, or refused to save power.
    }
  }
  const handleVisibility = () => {
    clearTimeout(timer)
    if (document.hidden) {
      departures += 1
      return
    }
    void stayAwake()
    const before = steps
    timer = setTimeout(() => {
      if (steps === before) for (const reject of [...waiting]) reject(new StalledError())
    }, STALL_MS)
  }
  document.addEventListener('visibilitychange', handleVisibility)
  void stayAwake()

  return {
    get departures() {
      return departures
    },
    guard: (step) =>
      new Promise((resolve, reject) => {
        waiting.add(reject)
        step
          .then(resolve, reject)
          .finally(() => {
            steps += 1
            waiting.delete(reject)
          })
      }),
    whenVisible: (signal) =>
      new Promise((resolve) => {
        const check = () => {
          if (document.hidden && !signal.aborted) return
          document.removeEventListener('visibilitychange', check)
          signal.removeEventListener('abort', check)
          resolve()
        }
        document.addEventListener('visibilitychange', check)
        signal.addEventListener('abort', check)
        check()
      }),
    close: () => {
      closed = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
      void lock?.release().catch(() => undefined)
    },
  }
}
