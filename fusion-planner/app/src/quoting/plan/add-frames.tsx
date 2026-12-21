import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  MinusCircleIcon,
  PencilSimpleIcon,
  PlusCircleIcon,
  PlusIcon,
  XIcon,
} from '@phosphor-icons/react'
import { Button, cn, IconButton, Tooltip } from '@toolpath/ui'
import type { FC, KeyboardEvent } from 'react'
import { Note } from '../common/note'
import { TiltStatus, type TiltState } from './folder-details'
import type { Footer } from './region-session'
import { LABEL, StagingBox } from './staging-box'

/** A 3+2 setup card's Add frames: its frames, those staged, and setups it can take in. */
export interface AddFramesView {
  tilt?: TiltState | undefined
  /** The frames it has, each with Edit and Remove; one listed to go struck through. */
  existing: ReadonlyArray<{
    key: string
    /** "Frame 1". */
    name: string
    /** "3 features". */
    detail: string
    color: string | undefined
    dropping: boolean
    /** Its line standing out on the part. */
    shown: boolean
  }>
  /** The frames staged, in order, each with what comes into it. */
  rows: ReadonlyArray<{
    key: string
    /** "Frame 3": its name once added. */
    name: string
    /** What it was staged from: "Region 31", "19 features from Setup 1". */
    from: string
    /** A setup moved in, its features with it: Edit (pencil), as a frame it has; else Add features. */
    moved: boolean
    /** Its line's colour on the part. */
    color: string | undefined
    /** Its line standing out on the part. */
    shown: boolean
  }>
  /** A face clicked that a setup already faces: move that setup in, or a new frame. */
  prompt: { setupName: string; onMove: () => void; onFrame: () => void } | null
  /** Other setups it can reach, each to move in as frames: "−Y · 19 features". */
  setups: ReadonlyArray<{
    id: string
    name: string
    detail: string
    /** Its features painted on the part, in its colour. */
    shown: boolean
  }>
  /** A frame's row clicked, had or listed: its line standing out on the part, or, already, not. */
  onShowFrame: (key: string) => void
  /** A setup's row clicked: its features shown on the part, or, shown already, hidden. */
  onShow: (id: string) => void
  nudging: boolean
  onLight: (regions: Array<number>) => void
  /** A staged frame off the list. */
  onRemove: (key: string) => void
  /** Add features / Edit: the list confirmed, then that frame opened. */
  onOpen: (key: string) => void
  /** A frame it has listed to go, or kept. */
  onDrop: (key: string) => void
  onJoin: (id: string) => void
  footer: Footer
  onDiscard: () => void
  onConfirm: () => void
}

/** A row's name in Add frames, clicked to show it on the part: pressed, shaded. */
const SHOW_ROW =
  'min-w-0 flex-1 truncate rounded px-1 text-left hover:bg-gray-100 dark:hover:bg-zinc-800'
const SHOWN_ROW = 'bg-gray-100 dark:bg-zinc-800'

/**
 * ↑ / ↓ on a row shown on the part: the one before or after it in the same list shown instead, as
 * a click on it would, so the keyboard arrows work while previewing.
 */
const stepShown = (event: KeyboardEvent<HTMLButtonElement>) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return
  }
  const group = event.currentTarget.dataset['showGroup'] ?? ''
  const root = event.currentTarget.closest('section') ?? document
  const rows = [...root.querySelectorAll<HTMLButtonElement>(`[data-show-group="${group}"]`)]
  const next = rows[rows.indexOf(event.currentTarget) + (event.key === 'ArrowDown' ? 1 : -1)]
  event.preventDefault()
  event.stopPropagation()
  if (next) {
    next.focus()
    next.click()
  }
}

export interface AddFramesProps {
  view: AddFramesView
}

/**
 * A 3+2 setup card's Frames: how its tilt is read, the frames it has and those staged (Add frames),
 * and the other setups it can take in as frames.
 */
export const AddFrames: FC<AddFramesProps> = ({ view }) => (
  <>
    <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
    <div className="flex flex-col gap-1.5 px-3 pb-3">
      <span className={LABEL}>Frames</span>
      {view.tilt ? <TiltStatus tilt={view.tilt} /> : null}
    </div>
    <StagingBox nudging={view.nudging} label="Add frames">
      {view.prompt ? (
        <div role="group" aria-label="Setup faces this way" className="flex flex-col gap-2">
          <Note kind="hint">{view.prompt.setupName} already faces this way.</Note>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={view.prompt.onMove}>
              <span className="flex items-center gap-1 whitespace-nowrap">
                <ArrowRightIcon aria-hidden weight="bold" />
                Move {view.prompt.setupName} to frame
              </span>
            </Button>
            <Button variant="muted" size="sm" onClick={view.prompt.onFrame}>
              <span className="whitespace-nowrap">New frame</span>
            </Button>
          </div>
        </div>
      ) : null}
      {view.existing.length === 0 && view.rows.length === 0 ? (
        <span className="text-gray dark:text-zinc-300">No frames yet.</span>
      ) : null}
      {view.existing.length > 0 ? (
        <ul aria-label="Frames in this setup" className="flex flex-col gap-1">
          {view.existing.map((frame) => (
            <li key={frame.key} data-op={frame.dropping ? 'remove' : undefined}>
              <div className="flex items-center gap-2">
                {frame.dropping ? (
                  <MinusCircleIcon
                    className="size-4 shrink-0 text-gray-400 dark:text-zinc-400"
                    aria-hidden
                  />
                ) : (
                  <span
                    aria-hidden
                    className="mx-1 size-2 shrink-0 rounded-full bg-gray-400 dark:bg-zinc-500"
                    style={frame.color ? { backgroundColor: frame.color } : undefined}
                  />
                )}
                <button
                  type="button"
                  aria-pressed={frame.shown}
                  aria-label={`Show ${frame.name} on the part`}
                  data-show-group="frames"
                  onKeyDown={stepShown}
                  onClick={() => view.onShowFrame(frame.key)}
                  className={cn(
                    SHOW_ROW,
                    frame.shown && SHOWN_ROW,
                    frame.dropping
                      ? 'text-gray-400 line-through dark:text-zinc-400'
                      : 'text-gray-700 dark:text-zinc-100',
                  )}
                >
                  {frame.dropping ? <span className="sr-only">Remove: </span> : null}
                  <span className="font-semibold">{frame.name}</span>
                  <span className="text-gray-400 dark:text-zinc-400"> · {frame.detail}</span>
                </button>
                {frame.dropping ? null : (
                  <Tooltip tip={`Edit ${frame.name}`}>
                    <IconButton
                      aria-label={`Edit ${frame.name}`}
                      variant="muted"
                      size="sm"
                      onClick={() => view.onOpen(frame.key)}
                    >
                      <PencilSimpleIcon aria-hidden />
                    </IconButton>
                  </Tooltip>
                )}
                <Tooltip tip={frame.dropping ? `Keep ${frame.name}` : `Remove ${frame.name}`}>
                  <IconButton
                    aria-label={frame.dropping ? `Keep ${frame.name}` : `Remove ${frame.name}`}
                    variant="muted"
                    size="sm"
                    onClick={() => view.onDrop(frame.key)}
                  >
                    {frame.dropping ? (
                      <ArrowCounterClockwiseIcon aria-hidden />
                    ) : (
                      <XIcon aria-hidden />
                    )}
                  </IconButton>
                </Tooltip>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {view.rows.length > 0 ? (
        <ul aria-label="Frames to add" className="flex flex-col gap-1">
          {view.rows.map((row) => (
            <li key={row.key} data-op="add">
              {/* One row a frame: its name, what it came from, Add features and ✕. */}
              <div className="flex items-center gap-2">
                <PlusCircleIcon
                  weight="fill"
                  className="size-4 shrink-0 text-info"
                  style={row.color ? { color: row.color } : undefined}
                  aria-hidden
                />
                <button
                  type="button"
                  aria-pressed={row.shown}
                  aria-label={`Show ${row.name} on the part`}
                  data-show-group="frames"
                  onKeyDown={stepShown}
                  onClick={() => view.onShowFrame(row.key)}
                  className={cn(
                    SHOW_ROW,
                    row.shown && SHOWN_ROW,
                    'text-gray-700 dark:text-zinc-100',
                  )}
                >
                  <span className="sr-only">Add: </span>
                  <span className="font-semibold">{row.name}</span>
                  <span className="text-gray-400 dark:text-zinc-400"> · {row.from}</span>
                </button>
                <Tooltip tip={row.moved ? `Edit ${row.name}` : `Add features to ${row.name}`}>
                  <IconButton
                    aria-label={row.moved ? `Edit ${row.name}` : `Add features to ${row.name}`}
                    variant="muted"
                    size="sm"
                    onClick={() => view.onOpen(row.key)}
                  >
                    {row.moved ? <PencilSimpleIcon aria-hidden /> : <PlusIcon aria-hidden />}
                  </IconButton>
                </Tooltip>
                <Tooltip tip={`Take ${row.name} off the list`}>
                  <IconButton
                    aria-label={`Take ${row.name} off the list`}
                    variant="muted"
                    size="sm"
                    onClick={() => view.onRemove(row.key)}
                  >
                    <XIcon aria-hidden />
                  </IconButton>
                </Tooltip>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </StagingBox>
    {view.setups.length > 0 ? (
      <div className="flex flex-col gap-1.5 px-3 pb-3">
        <span className={LABEL}>Move Setups to Frames</span>
        <ul aria-label="Move Setups to Frames" className="flex flex-col gap-1">
          {view.setups.map((setup) => (
            <li key={setup.id} className="flex items-center gap-2 text-sm">
              <button
                type="button"
                aria-pressed={setup.shown}
                aria-label={`Show ${setup.name} on the part`}
                data-show-group="setups"
                onKeyDown={stepShown}
                onClick={() => view.onShow(setup.id)}
                className={cn(
                  SHOW_ROW,
                  setup.shown && SHOWN_ROW,
                  'text-gray-700 dark:text-zinc-200',
                )}
              >
                {setup.name}
                <span className="font-normal text-gray-400 dark:text-zinc-400">
                  {' '}
                  · {setup.detail}
                </span>
              </button>
              <span className="shrink-0">
                <Button
                  variant="muted"
                  size="sm"
                  aria-label={`Move ${setup.name} to frame`}
                  onClick={() => view.onJoin(setup.id)}
                >
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <ArrowRightIcon aria-hidden weight="bold" />
                    Move to frame
                  </span>
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    ) : null}
  </>
)
