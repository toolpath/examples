import { useEffect, useState } from 'react'

import { onJob } from '../backend/backend'
import type { JobEvent, JobKind, PartFiles } from '../backend/types'

/**
 * The last event of the part's jobs of `kinds`, each event's part files (a job's result, or a
 * running event's: `onFiles`), and the job whose files came while it ran: Confirm plan's, its plan
 * made and sent while its toolpaths are calculated (`make_plan`).
 */
export function usePartJob(
  key: string,
  /** A module constant: a new array each render would hear jobs afresh each render. */
  kinds: ReadonlyArray<JobKind>,
  onFiles: (files: PartFiles) => void,
): { job: JobEvent | null; planMade: string | null } {
  const [job, setJob] = useState<JobEvent | null>(null)
  const [planMade, setPlanMade] = useState<string | null>(null)
  useEffect(
    () =>
      onJob((e) => {
        if (e.key !== key || !kinds.includes(e.kind)) {
          return
        }
        setJob(e)
        const files = (e.result as { files?: PartFiles } | null)?.files
        if (files) {
          onFiles(files)
          if (e.state === 'running') {
            setPlanMade(e.job)
          }
        }
      }),
    [key, kinds, onFiles],
  )
  return { job, planMade }
}
