import { Button, cn, Tooltip } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'
import type {
  DirectionAnalysis,
  PlanOrientationView,
  PlanSetupView,
  SetupProcess,
} from '@toolpath/plan'
import { directionName } from './direction-name'
import type { LevelFold } from './level-fold'
import { cssColor, NOT_YET } from './plan-tree'

/** The prototype's frosted panel, laid over the model. */
export const GLASS =
  'flex min-h-0 w-full flex-auto flex-col overflow-hidden rounded-xl border border-white/70 bg-white/70 shadow-lg backdrop-blur-md dark:border-zinc-700/60 dark:bg-zinc-900/70'

export interface LevelPanelProps {
  as?: 'aside' | 'section'
  label: string
  icon: ReactNode
  title: string
  /** Under the title while open. */
  subtitle?: string
  /** Under the title while folded, in place of `subtitle`. */
  summary?: string
  /** Beside the title, open or folded: what is flagged here. */
  flags?: ReactNode
  fold?: LevelFold
  children: ReactNode
}

/** How a setup holds the part. Turn waits for Toolpath to turn parts. */
const PROCESSES = [
  ['3axis', '3 axis'],
  ['3+1', '3+1'],
  ['3+2', '3+2'],
  ['turn', 'Turn'],
] as const

/** How a folder inside a setup is cut: from its parent's way, or — indexed — a tilt of its own. */
const CHILD_PROCESSES = [
  ['follow', 'Follow'],
  ['tilt', 'Tool orientation'],
] as const

/** A choice of a radio group: each sits in its tooltip's wrapper, which the group divides. */
const CHOICE = 'w-full px-1 py-1.5 text-sm font-medium'

/** A radio group of choices side by side, a rule between each. */
const CHOICES =
  'grid overflow-hidden rounded border border-gray-100 dark:border-zinc-800 [&>*:not(:first-child)]:border-l [&>*:not(:first-child)]:border-gray-100 dark:[&>*:not(:first-child)]:border-zinc-800'

/** How a choice not taken reads, and one that can't be. */
const CHOICE_IDLE =
  'text-gray hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent dark:text-zinc-300 dark:disabled:text-zinc-500'

export interface ProcessChoiceProps {
  process: SetupProcess | '3axis' | undefined
  onProcess?: (process: SetupProcess | undefined) => void
}

/** How a setup holds the part: 3 axis, 3+1 or 3+2 (Turn not yet); read-only without `onProcess`. */
export const ProcessChoice: FC<ProcessChoiceProps> = ({ process = '3axis', onProcess }) => (
  <div role="radiogroup" aria-label="Process Type" className={cn(CHOICES, 'grid-cols-4')}>
    {PROCESSES.map(([value, label]) => {
      const on = value === process
      const unsupported = value === 'turn'
      return (
        <Tooltip key={value} tip={unsupported ? NOT_YET : null}>
          <span className="flex">
            <button
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!onProcess || unsupported}
              onClick={() =>
                !on && onProcess?.(value === '3axis' || value === 'turn' ? undefined : value)
              }
              className={cn(CHOICE, on ? 'bg-info/15 font-semibold text-info' : CHOICE_IDLE)}
            >
              {label}
            </button>
          </span>
        </Tooltip>
      )
    })}
  </div>
)

export interface FolderDotProps {
  color: string | undefined
}

/** A folder's colour as a small dot, gray where it has none yet. */
export const FolderDot: FC<FolderDotProps> = ({ color }) => (
  <span
    aria-hidden
    className="size-2 shrink-0 rounded-full bg-gray-300 dark:bg-zinc-600"
    style={color ? { backgroundColor: color } : undefined}
  />
)

export interface DirectionRowsProps {
  rows: ReadonlyArray<{
    key: string
    label: string
    color: string | undefined
    direction: string
    action?: ReactNode
  }>
}

/**
 * The ways a folder is cut from — Setup Z, a tool orientation — each with its colour and the
 * direction's name; `action` sits at a row's end (the New folder box's Flip).
 */
export const DirectionRows: FC<DirectionRowsProps> = ({ rows }) => (
  <dl className="rounded border border-gray-100 px-2 py-1 text-sm dark:border-zinc-800">
    {rows.map((row) => (
      <div key={row.key} className="flex items-center gap-2 py-1">
        <FolderDot color={row.color} />
        <dt className="flex-1 text-gray dark:text-zinc-300">{row.label}</dt>
        <dd className="font-medium tabular-nums text-gray-600 dark:text-zinc-100">
          {row.direction}
        </dd>
        {/* A dl's group holds only dt and dd; `contents` lays the action out as it was. */}
        {row.action ? <dd className="contents">{row.action}</dd> : null}
      </div>
    ))}
  </dl>
)

export interface FolderSettingsProps {
  setup: PlanSetupView
  colorOf: (orientation: PlanOrientationView) => number
  /** The folder it is in, below the top. */
  parentName: string | null
  /** Inside a 3+1 or 3+2 setup, where a folder may be a tilt of its own. */
  insideIndexed: boolean
  /** Hold the setup 3 axis (undefined), 3+1 or 3+2; absent where nothing can be changed. */
  onProcess?: (process: SetupProcess | undefined) => void
  /** Make the folder a tool orientation — its tilt picked next — or follow again; absent likewise. */
  onToolOrientation?: (on: boolean) => void
  /** Where Toolpath's analysis of the folder's direction stands, which decides what it can take. */
  analysis?: DirectionAnalysis
  /** Have Toolpath analyze the folder's direction; absent where nothing can be changed. */
  onAnalyze?: () => void
}

/**
 * Main's folder rows, unchanged: how a folder holds the part, the way it is cut from and
 * that direction's analysis, with Analyze. The folder card shows them under its unfolded line.
 */
export const FolderSettings: FC<FolderSettingsProps> = ({
  setup,
  colorOf,
  parentName,
  insideIndexed,
  onProcess,
  onToolOrientation,
  analysis,
  onAnalyze,
}) => {
  const top = setup.depth === 0
  /** What each way of a folder inside another means, on its choice's tooltip; why not, where not. */
  const childTip = (value: 'follow' | 'tilt', offered: boolean) =>
    value === 'follow'
      ? `Cut from ${parentName}’s direction`
      : offered
        ? 'Cut from a tilt of its own, the part turned in its setup'
        : 'Only a 3+1 or 3+2 setup has tilts'
  return (
    <div className="flex flex-col gap-2">
      {top ? (
        <ProcessChoice process={setup.process} onProcess={onProcess} />
      ) : (
        <div role="radiogroup" aria-label="Process Type" className={cn(CHOICES, 'grid-cols-2')}>
          {CHILD_PROCESSES.map(([value, label]) => {
            const on = (value === 'tilt') === setup.orientation
            const offered = value === 'follow' || insideIndexed
            return (
              <Tooltip key={value} tip={childTip(value, offered)}>
                <span className="flex">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!onToolOrientation || !offered}
                    onClick={() => !on && onToolOrientation?.(value === 'tilt')}
                    className={cn(CHOICE, on ? 'bg-info/15 font-semibold text-info' : CHOICE_IDLE)}
                  >
                    {label}
                  </button>
                </span>
              </Tooltip>
            )
          })}
        </div>
      )}
      <DirectionRows
        rows={setup.orientations.map((orientation, index) => ({
          key: orientation.id,
          label: `${top ? 'Setup Z' : setup.orientation ? 'Tool orientation' : 'Cut from'}${index > 0 ? ` ${index + 1}` : ''}`,
          color: cssColor(colorOf(orientation)),
          direction: directionName(orientation.direction),
        }))}
      />
      {/* An analysis under way shows in the folder card's place for its tools. */}
      {analysis === 'unanalyzed' ? (
        <div className="mt-2 flex items-center justify-between gap-2 text-sm">
          <span className="text-gray dark:text-zinc-300">
            Not analyzed yet: nothing can be pinned here.
          </span>
          {onAnalyze ? (
            <Tooltip tip="Have Toolpath read this direction's features.">
              <Button variant="secondary" size="sm" onClick={onAnalyze}>
                Analyze direction
              </Button>
            </Tooltip>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** A process's name, as the folded line says it. */
export const processName = (setup: PlanSetupView, parentName: string | null): string =>
  setup.depth === 0
    ? PROCESSES.find(([value]) => value === setup.process)![1]
    : setup.orientation
      ? 'Tool orientation'
      : `Following ${parentName}`

export interface RowProps {
  label: string
  children: ReactNode
}
