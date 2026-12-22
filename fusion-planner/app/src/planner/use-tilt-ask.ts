import { useEffect, useRef, useState } from 'react'

import { backend, onJob } from '../backend/backend'
import type { PartFiles } from '../backend/types'
import { tiltCovers } from '../quoting/common/part-directions'
import type { DirectionStanding } from '../quoting/plan/region-session'

/*
  The Plan page's ask for the part's analysis at its 3+2 setups' tilt, as quoting's
  `use-tilt-ask.ts` asks: the report then lists the features of the directions the machine tilts to
  (`tiltDirections`), which a 3+2 setup's Adopt offers and its frames face. Asked as an edit makes
  a 3+2 setup need the tilt, or as the person first stages something, clicks a face or switches
  Selection Mode in an open 3+2 setup; never by a page or setup opening, since each ask is a
  metered analysis. The add-in has one machine, so one tilt (`MAX_TILT_DEG`), and no server: the
  ask is the add-in's `tilt` job (`add_tilt`), and the page reads the part's report again once it
  is done (`onAnalyzed`). "Analyzing…" from the ask until the report read for the tilt is in;
  failed once the job failed, or once it is done and the report read since is still not read for
  the tilt. A failed ask is sent again only by its Retry.
*/

/**
 * The page's ask, for `tilt`: its job out; done, the page then holding `report` (what it reads
 * again replaces it); or failed, saying why.
 */
export type TiltAsked = { tilt: number } & (
  | { state: 'out' }
  | { state: 'done'; report: unknown }
  | { state: 'failed'; refusal: string }
)

/**
 * Where the report stands with the tilt the 3+2 setups need (`tilt`): read for it or more
 * (`analyzed`, though it may list no tilt direction); on its way; failed; or not asked yet
 * (`unanalyzed`). An ask for less than `tilt` is not asked for it.
 */
export const tiltStanding = (
  tilt: number,
  report: unknown,
  asked: TiltAsked | null,
): DirectionStanding => {
  if (tiltCovers(report, tilt)) {
    return 'analyzed'
  }
  if (!asked || asked.tilt < tilt) {
    return 'unanalyzed'
  }
  switch (asked.state) {
    case 'out':
      return 'analyzing'
    case 'done':
      return report === asked.report ? 'analyzing' : 'failed'
    case 'failed':
      return 'failed'
  }
}

/** Said where the tilt job failed with no words of its own. */
const NOT_ANALYZED_AT_TILT = 'Toolpath could not analyze the part at its tilt.'

export interface TiltAsk {
  /** Where the report stands with `tilt` (`tiltStanding`). */
  standingOf: (tilt: number) => DirectionStanding
  /** Have Toolpath analyze the part at `tilt` where it is not asked yet: a failed one waits for `retry`. */
  ensure: (tilt: number) => void
  /** Ask again for a tilt that failed. */
  retry: (tilt: number) => void
  /** The last refusal of the ask, until it is asked again. */
  refusal: string | null
}

export const useTiltAsk = ({
  partKey,
  report,
  onAnalyzed,
  refuse,
}: {
  /** The part's key in the add-in's cache. */
  partKey: string
  report: unknown
  /** Read the part's report again, the job done: its files then. */
  onAnalyzed: (files: PartFiles) => Promise<void>
  /** Say an ask was refused. */
  refuse: (message: string) => void
}): TiltAsk => {
  const [asked, setAsked] = useState<TiltAsked | null>(null)
  /** The tilt the job out is for: one at a time, as the add-in runs one per part. */
  const out = useRef<number | null>(null)
  /** The report the page holds now, for a job that ends after the render that asked. */
  const now = useRef(report)
  now.current = report
  const callbacks = useRef({ onAnalyzed, refuse })
  callbacks.current = { onAnalyzed, refuse }

  const fail = (tilt: number, refusal: string) => {
    out.current = null
    callbacks.current.refuse(refusal)
    setAsked({ tilt, state: 'failed', refusal })
  }
  useEffect(
    () =>
      onJob((e) => {
        const tilt = out.current
        if (e.key !== partKey || e.kind !== 'tilt' || tilt === null || e.state === 'running') {
          return
        }
        if (e.state === 'failed') {
          fail(tilt, e.error ?? NOT_ANALYZED_AT_TILT)
          return
        }
        out.current = null
        setAsked({ tilt, state: 'done', report: now.current })
        const files = (e.result as { files?: PartFiles } | null)?.files
        if (files) {
          callbacks.current
            .onAnalyzed(files)
            .catch((err: unknown) =>
              fail(tilt, err instanceof Error ? err.message : NOT_ANALYZED_AT_TILT),
            )
        }
      }),
    // `fail` reads only refs and setters.
    [partKey],
  )

  const standingOf = (tilt: number) => tiltStanding(tilt, report, asked)
  const send = (tilt: number) => {
    if (out.current !== null) {
      return
    }
    out.current = tilt
    setAsked({ tilt, state: 'out' })
    backend
      .addTilt(partKey, tilt)
      .catch((err: unknown) =>
        fail(tilt, err instanceof Error ? err.message : NOT_ANALYZED_AT_TILT),
      )
  }
  return {
    standingOf,
    ensure: (tilt) => {
      if (standingOf(tilt) === 'unanalyzed') {
        send(tilt)
      }
    },
    retry: send,
    refusal: asked?.state === 'failed' ? asked.refusal : null,
  }
}
