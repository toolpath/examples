import { useEffect, useRef } from 'react'

import { onJob } from '../backend/backend'
import type { JobEvent, JobKind, PartFiles } from '../backend/types'

/** How a part's further analysis ended: done, read against the report the page held then; or refused. */
export type AnalysisEnd = { state: 'done'; report: unknown } | { state: 'failed'; refusal: string }

/**
 * A part's further analysis of one `kind`, one job out at a time: what the tilt's ask
 * (`useTiltAsk`) and the directions' (`useDirectionAsks`) share. `send` starts the job for `what`;
 * `ended` hears how it ended: done, with the report the page held as it ended, which `onAnalyzed`
 * then reads again; or refused, the refusal said (`refuse`). Only the job `send` started is heard,
 * by the id the add-in answers it with: one that ends before that answer is kept till it comes.
 */
export function useAnalysisJob<T>({
  kind,
  partKey,
  report,
  onAnalyzed,
  refuse,
  unexplained,
  ended,
}: {
  /** A module constant: the job's kind. */
  kind: JobKind
  /** The part's key in the add-in's cache. */
  partKey: string
  report: unknown
  /** Read the part's report again, the job done: its files then. */
  onAnalyzed: (files: PartFiles) => Promise<void>
  /** Say an ask was refused. */
  refuse: (message: string) => void
  /** A module constant: the refusal where the add-in gives none. */
  unexplained: string
  /** How the job for `what` ended. */
  ended: (what: T, end: AnalysisEnd) => void
}): {
  /** What the job out is for; null for none. */
  out: () => T | null
  /** Start the job for `what` (`start`, answering its id), none being out. */
  send: (what: T, start: () => Promise<{ job: string }>) => void
  /** The report the page holds now, for an ask made after the render it was made in. */
  now: { readonly current: unknown }
} {
  /** The job out: what it is for, and its id once the add-in has answered it. */
  const out = useRef<{ what: T; job: string | null } | null>(null)
  /** This part's jobs of `kind` that ended while the id of the one out was still to come. */
  const early = useRef(new Map<string, JobEvent>())
  const now = useRef(report)
  now.current = report
  const callbacks = useRef({ onAnalyzed, refuse, ended })
  callbacks.current = { onAnalyzed, refuse, ended }

  const fail = (what: T, err: unknown) => {
    const refusal = typeof err === 'string' ? err : err instanceof Error ? err.message : unexplained
    if (out.current?.what === what) {
      out.current = null
    }
    callbacks.current.refuse(refusal)
    callbacks.current.ended(what, { state: 'failed', refusal })
  }
  /** The job out ended (`e`). */
  const end = (what: T, e: JobEvent) => {
    if (e.state === 'failed') {
      fail(what, e.error ?? unexplained)
      return
    }
    out.current = null
    callbacks.current.ended(what, { state: 'done', report: now.current })
    const files = (e.result as { files?: PartFiles } | null)?.files
    if (files) {
      callbacks.current.onAnalyzed(files).catch((err: unknown) => fail(what, err))
    }
  }
  useEffect(
    () =>
      onJob((e) => {
        const asked = out.current
        if (e.key !== partKey || e.kind !== kind || asked === null || e.state === 'running') {
          return
        }
        if (asked.job === null) {
          early.current.set(e.job, e)
        } else if (asked.job === e.job) {
          end(asked.what, e)
        }
      }),
    // `end` reads only refs and the module constant `unexplained`.
    [partKey, kind, unexplained],
  )
  return {
    out: () => out.current?.what ?? null,
    send: (what, start) => {
      out.current = { what, job: null }
      early.current.clear()
      start().then(
        ({ job }) => {
          if (out.current?.what !== what) {
            return
          }
          out.current = { what, job }
          const ended = early.current.get(job)
          early.current.clear()
          if (ended) {
            end(what, ended)
          }
        },
        (err: unknown) => fail(what, err),
      )
    },
    now,
  }
}
