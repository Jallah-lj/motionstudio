import { useEffect, useState } from 'react'
import { takeStills } from '../render/stills'
import type { StillJob } from '../render/stills'

/** Small pictures for these jobs. Places stay empty until theirs is ready, or when it can't be made. `jobs` must keep its identity while nothing changes. */
export function useStills(jobs: readonly StillJob[], sceneIndex: number, longest: number, paused: boolean): readonly (string | undefined)[] {
  const [made, setMade] = useState<{ jobs: readonly StillJob[]; urls: (string | undefined)[] }>({ jobs: [], urls: [] })
  const complete = made.jobs === jobs && made.urls.filter(Boolean).length === jobs.length
  useEffect(() => {
    if (paused || complete) return
    const controller = new AbortController()
    void takeStills(jobs, sceneIndex, longest, (index, url) => {
      if (controller.signal.aborted) return
      setMade((current) => {
        // The last ones stay until the new ones replace them, so that nothing flickers.
        const urls = [...current.urls]
        urls[index] = url
        return { jobs: index === jobs.length - 1 ? jobs : current.jobs, urls }
      })
    }, controller.signal).catch((error: unknown) => console.warn('The small pictures could not be made', error))
    return () => controller.abort()
  }, [jobs, sceneIndex, longest, paused, complete])
  return made.urls
}
