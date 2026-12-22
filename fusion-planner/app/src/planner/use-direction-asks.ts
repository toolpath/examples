import {
  directionAnalysis,
  type DirectionAnalysis,
  type DirectionsKnown,
  matchDirection,
  type PlanDirection,
  sameDirection,
} from '@toolpath/plan'
import { useEffect, useRef, useState } from 'react'

import { backend } from '../backend/backend'
import type { PartFiles } from '../backend/types'
import { directionKey, type DirectionStanding } from '../quoting/plan/region-session'
import { useAnalysisJob } from './use-analysis-job'

/*
  The Plan page's asks for a direction's analysis, as quoting's `use-direction-asks.ts` asks (D-49):
  a setup or frame made facing a direction Toolpath hasn't analyzed has Toolpath analyze it, so its
  features follow, Adopt offers them and its reach is drawn from it. Each ask is a metered analysis,
  kept on the part for good: a direction is asked for once, never one analyzed or a tilt
  direction's (whose features are in already), and one that failed only by its Retry.

  The add-in has no server: the ask is the add-in's `directions` job (`add_directions`), one at a
  time for a part, what is asked meanwhile sent together after it. The page reads the part's report
  again once a job is done (`onAnalyzed`). "Analyzing…" from the ask until the report read again
  lists the direction as analyzed; failed once the job failed, or once it is done and the report
  read since still does not. Quoting asks only for a setup's direction; the add-in asks for a
  frame's too.

  While the part's tilt analysis is out (`tilting`), asks wait for it: it may bring the direction
  as one of its own, which then needs no ask. A near copy of a direction the part has (within
  0.1°, not exactly it) is refused, never asked, as quoting's server refuses it (`near_known`):
  Toolpath would keep it as one more direction, billed, beside the one it has.
*/

/** A direction's ask: waiting for the job out, its own job out, done, or failed. */
export type DirectionAsked =
  | { state: 'queued' }
  | { state: 'out' }
  /** Done, the page then holding `report`: the one it reads again replaces it. */
  | { state: 'done'; report: unknown }
  | { state: 'failed'; refusal: string }

/**
 * Where a direction stands with its ask (quoting's `directionStanding`, read off the add-in's job):
 * analyzed; on its way from the ask until the report read again lists it; failed, by the job or by
 * that report; or not asked yet (`unanalyzed`).
 */
export const askStanding = (
  analysis: DirectionAnalysis,
  asked: DirectionAsked | undefined,
  report: unknown,
): DirectionStanding => {
  if (analysis === 'analyzed') {
    return 'analyzed'
  }
  if (!asked) {
    return 'unanalyzed'
  }
  switch (asked.state) {
    case 'queued':
    case 'out':
      return 'analyzing'
    case 'done':
      return report === asked.report ? 'analyzing' : 'failed'
    case 'failed':
      return 'failed'
  }
}

/** Said where the directions job failed with no words of its own. */
const NOT_ANALYZED_DIRECTION = 'Toolpath could not analyze that direction.'

/** Said where a direction asked for is a near copy of one the part has: quoting's server's words. */
export const NEAR_KNOWN = 'Toolpath already has that direction: use its own, exactly as served.'

export interface DirectionAsks {
  /**
   * Have Toolpath analyze the directions one edit's setups or frames now face, each where it is
   * neither analyzed nor asked for already, together in one job: their features follow. A failed
   * one waits for `retry`.
   */
  analyze: (directions: ReadonlyArray<PlanDirection>) => void
  /** Ask again for a direction that failed. */
  retry: (direction: PlanDirection) => void
  /** Where a direction stands with the part, asks apart (a tilt direction's analyzed). */
  analysisOf: (direction: PlanDirection) => DirectionAnalysis
  /** Where a direction stands (`askStanding`). */
  standingOf: (direction: PlanDirection) => DirectionStanding
  /** The last refusal of a direction's ask, until it is asked again. */
  refusalOf: (direction: PlanDirection) => string | null
  /**
   * Every ask in: none waiting, out, or done with the report still to be read again. Confirm plan
   * waits for it, as quoting's Apply does, so a plan never names a direction not analyzed yet.
   */
  settled: boolean
}

export const useDirectionAsks = ({
  partKey,
  report,
  directions,
  tiltDirections,
  tilting,
  onAnalyzed,
  refuse,
}: {
  /** The part's key in the add-in's cache. */
  partKey: string
  report: unknown
  /** What the report says of the part's directions (`PartInputs.directions`). */
  directions: DirectionsKnown
  /** The report's tilt directions: their features are in, so none is asked for. */
  tiltDirections: ReadonlyArray<PlanDirection>
  /** The part's tilt analysis is out: asks wait for it. */
  tilting: boolean
  /** Read the part's report again, a job done: its files then. */
  onAnalyzed: (files: PartFiles) => Promise<void>
  /** Say an ask was refused. */
  refuse: (message: string) => void
}): DirectionAsks => {
  const [asked, setAsked] = useState<Readonly<Record<string, DirectionAsked>>>({})
  /** The asks as they stand this moment, for asks made between renders. */
  const askedNow = useRef(asked)
  /** The directions asked for while a job is out: sent together once it ends. */
  const queued = useRef<Array<PlanDirection>>([])
  /**
   * The directions a near copy is refused against, as quoting's server checks (`near_known`): those
   * analyzed or detected, which a setup's pick snaps to, as a frame's does (with the tilt's too).
   */
  const known = [...(directions.analyzed ?? []), ...(directions.discovered ?? [])]
  const analysisOf = (direction: PlanDirection): DirectionAnalysis =>
    directionAnalysis(direction, {
      ...directions,
      analyzed: [...(directions.analyzed ?? []), ...tiltDirections],
    })
  /** What this render reads of the part, for asks sent once a job or the tilt is over. */
  const part = useRef({ analysisOf, known, tilting })
  part.current = { analysisOf, known, tilting }

  const mark = (ways: ReadonlyArray<PlanDirection>, state: DirectionAsked) => {
    const next = {
      ...askedNow.current,
      ...Object.fromEntries(ways.map((way) => [directionKey(way), state])),
    }
    askedNow.current = next
    setAsked(next)
  }
  // The directions the job out is for: one at a time, as the add-in runs one per part.
  const job = useAnalysisJob<ReadonlyArray<PlanDirection>>({
    kind: 'directions',
    partKey,
    report,
    onAnalyzed,
    refuse,
    unexplained: NOT_ANALYZED_DIRECTION,
    ended: (ways, end) => {
      mark(ways, end)
      sendQueued()
    },
  })
  const send = (ways: Array<PlanDirection>) => {
    mark(ways, { state: 'out' })
    job.send(ways, () =>
      backend.addDirections(
        partKey,
        ways.map(({ x, y, z }) => ({ x, y, z })),
      ),
    )
  }
  /**
   * What was asked for while a job or the tilt was out, sent now neither is: each still to be
   * analyzed, as the part reads now (the tilt may have brought it). One the part has in the
   * meantime stays marked queued, which its analysis outranks.
   */
  const sendQueued = () => {
    if (job.out() !== null || part.current.tilting) {
      return
    }
    const ways = queued.current.filter(
      (way) => part.current.analysisOf(way) !== 'analyzed' && !refusedNear(way),
    )
    queued.current = []
    if (ways.length > 0) {
      send(ways)
    }
  }
  /** Refuse `way` where it is a near copy of a direction the part has (`NEAR_KNOWN`). */
  const refusedNear = (way: PlanDirection): boolean => {
    const { known: had } = part.current
    if (had.some((each) => sameDirection(each, way)) || matchDirection(had, way).index < 0) {
      return false
    }
    refuse(NEAR_KNOWN)
    mark([way], { state: 'failed', refusal: NEAR_KNOWN })
    return true
  }
  // The tilt in: what waited for it goes, as the report it brought reads it.
  useEffect(() => {
    if (!tilting) {
      sendQueued()
    }
    // `sendQueued` reads only refs and setters.
  }, [tilting])

  const standingOf = (direction: PlanDirection) =>
    askStanding(analysisOf(direction), asked[directionKey(direction)], report)
  /** Ask for `ways`, one edit's, in one job: at once, or once the job out and the tilt are in. */
  const ask = (ways: ReadonlyArray<PlanDirection>) => {
    const asking = ways.filter((way) => !refusedNear(way))
    if (asking.length === 0) {
      return
    }
    if (job.out() === null && !tilting) {
      send(asking)
      return
    }
    queued.current = [...queued.current, ...asking]
    mark(asking, { state: 'queued' })
  }
  return {
    analyze: (directions) => {
      const ways = directions.filter(
        (direction, at) =>
          directions.findIndex((other) => directionKey(other) === directionKey(direction)) === at &&
          askStanding(
            analysisOf(direction),
            askedNow.current[directionKey(direction)],
            job.now.current,
          ) === 'unanalyzed',
      )
      ask(ways)
    },
    retry: (direction) => {
      const was = askedNow.current[directionKey(direction)]
      if (was?.state === 'failed' || was?.state === 'done') {
        ask([direction])
      }
    },
    analysisOf,
    standingOf,
    settled: Object.values(asked).every(
      (each) => each.state === 'failed' || (each.state === 'done' && each.report !== report),
    ),
    refusalOf: (direction) => {
      const was = asked[directionKey(direction)]
      return was?.state === 'failed' ? was.refusal : null
    },
  }
}
