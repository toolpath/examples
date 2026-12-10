import { CheckCircleIcon, CircleIcon, CircleNotchIcon } from '@phosphor-icons/react'
import { Card, cn, ProgressBar } from '@toolpath/ui'
import { useRef } from 'react'

import type { JobEvent, JobKind } from '../backend/types'

/*
  What a wait looks like: a Toolpath UI Card over the page, the job's stages in order — done ticked, the
  current one spinning, those still to come grey — a ProgressBar where the stage has a count (no
  timer). Every card stands in the middle of the window; a blocking job also dims and locks the
  page under it. Confirm plan is one card on Review: locking it until the plan is made, then
  locking nothing while the toolpaths are calculated.

  The stages are the add-in's progress messages (engine_jobs.py). A stage the job skipped (no
  Fusion libraries to send, toolpaths calculated already) is left out rather than ticked: only a
  stage the job reported is ever shown done.
*/

interface JobStages {
  title: string
  /** The stages in the order the job goes through them; the first is the one before any message. */
  stages: ReadonlyArray<string>
  /** Whether the page waits for it: false for a job the user works beside. */
  blocking: boolean
  /** Messages shown as one of the stages: what the page has no use for, said as what it does. */
  aliases?: Record<string, string>
  /** Stages another job did before this one, shown done: the analysis, before Toolpath's own plan. */
  doneBefore?: ReadonlyArray<string>
}

const READ_LIBRARIES = 'Reading tool libraries in Fusion'
const SENDING = 'Sending tool libraries'
const PLANNING = 'Planning'
const CALCULATING = 'Calculating toolpaths'
const DOWNLOADING = 'Downloading toolpaths'

/**
 * The way to Plan, one card from Next until Plan can be used: Analyzing part, Finding machining directions, Recognizing features. Each is a
 * step the add-in really runs, not a guess from the Engine's percent (it reports no stages): the
 * body's export, upload and the Engine's analysis; Toolpath's own plan, whose setups are the
 * directions Auto plan and Auto folders offer; the features' datasheets, read after it.
 */
const OPENING_STAGES = [
  'Analyzing part',
  'Finding machining directions',
  'Recognizing features',
] as const
const OPENING_TITLE = 'Analyzing the part'

const OPENING = { title: OPENING_TITLE, stages: OPENING_STAGES, blocking: true } as const

const ANALYSIS: JobStages = {
  ...OPENING,
  aliases: {
    'Exporting the body from Fusion': 'Analyzing part',
    Uploading: 'Analyzing part',
    Analyzing: 'Analyzing part',
    'Reading the analysis': 'Analyzing part',
    // A part opened from the cache reads its datasheets where they are still missing.
    'Reading feature details': 'Recognizing features',
  },
}

/** Toolpath's own plan, for Auto plan and Auto folders (plan only): the rest of the way to Plan. */
const AUTO_PLAN: JobStages = {
  ...OPENING,
  doneBefore: ['Analyzing part'],
  aliases: {
    [READ_LIBRARIES]: 'Finding machining directions',
    [SENDING]: 'Finding machining directions',
    [PLANNING]: 'Finding machining directions',
    'Reading feature details': 'Recognizing features',
  },
}

/**
 * Confirm plan, in three steps: Matching tools (the crib's Fusion libraries read
 * and sent), Creating setups (Toolpath's plan), Creating operations (its toolpaths, calculated and
 * downloaded). What locks Review is the page's to say (`JobCard`'s `blocking`): until the plan is made.
 */
const CONFIRM_PLAN: JobStages = {
  title: 'Confirming plan',
  stages: ['Matching tools', 'Creating setups', 'Creating operations'],
  blocking: true,
  aliases: {
    [READ_LIBRARIES]: 'Matching tools',
    [SENDING]: 'Matching tools',
    [PLANNING]: 'Creating setups',
    [CALCULATING]: 'Creating operations',
    [DOWNLOADING]: 'Creating operations',
  },
}

const STAGES_OF: Partial<Record<JobKind, JobStages>> = {
  export: ANALYSIS,
  prepare: ANALYSIS,
  plan: CONFIRM_PLAN,
  autoplan: AUTO_PLAN,
  // Load in Fusion of Review's plan: Load waits for its toolpaths (`loadBlocked`), so only the load is left.
  generate: { title: 'Loading in Fusion', stages: ['Loading into Fusion'], blocking: true },
}

/** A wait the page shows before its job has said anything, or after it ended (its files being read). */
export const standInJob = (
  kind: JobKind,
  key: string,
  { job = kind, message = null }: { job?: string; message?: string | null } = {},
): JobEvent => ({
  job,
  kind,
  key,
  state: 'running',
  message,
  progress: null,
  result: null,
  error: null,
})

type StageState = 'done' | 'current' | 'todo'

interface StageRow {
  label: string
  state: StageState
}

/** The stage a progress message is: one of the kind's, itself or with a detail after a colon. */
const stageOf = (stages: ReadonlyArray<string>, message: string): number =>
  stages.findIndex((stage) => message === stage || message.startsWith(`${stage}:`))

/**
 * The card's rows: the stages the job reported, in order, done but for the last (current), then
 * those still to come. A message that is none of the stages is shown as it is. `of`: the job's
 * kind, for its own stages, or the stages the page shows of it.
 */
export function stageRows(
  of: JobKind | JobStages,
  reported: ReadonlyArray<string | null>,
): Array<StageRow> {
  const shape = typeof of === 'string' ? STAGES_OF[of] : of
  const stages = shape?.stages ?? []
  const aliases = shape?.aliases ?? {}
  const before = shape?.doneBefore ?? []
  const seen: Array<string> = [...before]
  let at = before.reduce((most, stage) => Math.max(most, stages.indexOf(stage)), -1)
  // Before any message, the job is at its first stage still to do.
  const first = stages.find((stage) => !before.includes(stage)) ?? null
  for (const said of reported) {
    const message = said !== null ? (aliases[said] ?? said) : first
    const label = message ?? stages[0] ?? 'Starting'
    const index = message === null ? 0 : stageOf(stages, message)
    const shown = index >= 0 ? stages[index]! : label
    if (seen[seen.length - 1] !== shown) {
      seen.push(shown)
    }
    if (index >= 0) {
      at = Math.max(at, index)
    }
  }
  const rows: Array<StageRow> = seen.map((label, i) => ({
    label,
    state: i === seen.length - 1 ? 'current' : 'done',
  }))
  for (const label of stages.slice(at + 1)) {
    if (!seen.includes(label)) {
      rows.push({ label, state: 'todo' })
    }
  }
  return rows
}

/**
 * Whether `next` carries on the wait `was` began: the same job, prepare after the body's export
 * (Next), or Confirm plan's job after the stand-in shown while it starts (`job: 'confirm'`).
 */
export const continuesWait = (
  was: { job: string; kind: JobKind; key: string },
  next: JobEvent,
): boolean =>
  was.job === next.job ||
  // The export is keyed by the body's token, its analysis by the part's cache key: one Next runs at a time.
  (was.kind === 'export' && next.kind === 'prepare') ||
  (was.key === next.key && was.job === 'confirm' && next.kind === 'plan')

/** The running job's messages so far. */
function useJobTrail(job: JobEvent | null): { reported: Array<string | null> } | null {
  const trail = useRef<{
    job: string
    kind: JobKind
    key: string
    reported: Array<string | null>
  } | null>(null)
  // The body's export done is not the wait done: its analysis (`prepare`) always follows.
  if (!job || !(job.state === 'running' || (job.kind === 'export' && job.state === 'done'))) {
    trail.current = null
    return null
  }
  if (!trail.current || !continuesWait(trail.current, job)) {
    trail.current = { job: job.job, kind: job.kind, key: job.key, reported: [] }
  } else {
    trail.current = { ...trail.current, job: job.job, kind: job.kind }
  }
  const last = trail.current.reported[trail.current.reported.length - 1]
  if (trail.current.reported.length === 0 || last !== job.message) {
    trail.current.reported = [...trail.current.reported, job.message]
  }
  return trail.current
}

const ICON = 'size-3.5 shrink-0'

export interface JobCardProps {
  job: JobEvent | null
  /** Whether it locks the page, where the page knows better than its kind (Confirm plan, once its plan is made). */
  blocking?: boolean
  children?: React.ReactNode
}

/**
 * The card for a running job, over its page: `children` is the page. Nothing is drawn over it when
 * no job of a kind with stages is running.
 */
export const JobCard = ({ job, blocking: locks, children }: JobCardProps) => {
  const kind = job ? STAGES_OF[job.kind] : undefined
  const trail = useJobTrail(job)
  const showing = trail !== null && kind !== undefined
  const blocking = showing && (locks ?? kind.blocking)
  const rows = showing ? stageRows(kind, trail.reported) : []
  const card = showing ? (
    <Card className="w-72 shadow-lg">
      <div
        role="status"
        aria-live="polite"
        aria-label={kind.title}
        className="flex flex-col gap-2 p-3"
      >
        <h2 className="truncate text-sm font-semibold text-gray-600 dark:text-zinc-50">
          {kind.title}
        </h2>
        <ol className="flex flex-col gap-1 text-xs">
          {rows.map((row) => (
            <li
              key={row.label}
              data-state={row.state}
              className={cn('flex items-center gap-1.5', {
                'text-gray-500 dark:text-zinc-300': row.state === 'done',
                'font-semibold text-gray-700 dark:text-zinc-50': row.state === 'current',
                'text-gray-300 dark:text-zinc-400': row.state === 'todo',
              })}
            >
              {row.state === 'done' ? (
                <CheckCircleIcon weight="fill" className={cn(ICON, 'text-success')} aria-hidden />
              ) : row.state === 'current' ? (
                <CircleNotchIcon
                  weight="bold"
                  className={cn(ICON, 'animate-spin text-info')}
                  aria-hidden
                />
              ) : (
                <CircleIcon className={ICON} aria-hidden />
              )}
              <span className="truncate">{row.label}</span>
              <span className="sr-only">
                {row.state === 'done' ? ' (done)' : row.state === 'current' ? ' (now)' : ''}
              </span>
            </li>
          ))}
        </ol>
        {job?.progress != null ? (
          <ProgressBar size="sm" progress={Math.max(2, Math.round(job.progress * 100))} />
        ) : null}
      </div>
    </Card>
  ) : null

  return (
    <div className="relative h-full min-h-0">
      <div className="h-full min-h-0" inert={blocking ? true : undefined}>
        {children}
      </div>
      {card ? (
        <div
          className={cn(
            'absolute inset-0 z-20 flex items-center justify-center',
            blocking
              ? 'bg-gray-50/60 backdrop-blur-[1px] dark:bg-zinc-975/60'
              : 'pointer-events-none',
          )}
        >
          <div className="pointer-events-auto">{card}</div>
        </div>
      ) : null}
    </div>
  )
}
