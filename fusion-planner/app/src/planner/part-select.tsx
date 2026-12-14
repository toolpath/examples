import { CursorClickIcon, XIcon } from '@phosphor-icons/react'
import { Button, cn, IconButton, Tooltip } from '@toolpath/ui'
import { useEffect, useRef, useState } from 'react'

import { backend, onJob } from '../backend/backend'
import type { BodyRow } from '../backend/types'
import { pickButton, pickEvent, type PickPurpose, type PickState } from './pick-state'

/*
  Picking a body by clicking it in the Fusion view, as the legacy Toolpath add-in's "Target Body" and
  "Stock Body" do: a button with the body's name that, pressed, waits for a click in the view (the
  add-in's `pick` job holds Fusion's selection prompt open until a body is clicked or Esc is
  pressed, and Fusion with it), and a × to clear it. Pressed again while it waits, it cancels the
  pick; while another body's pick waits, it is locked.
*/

/** Ask Fusion for a body clicked in its view; `onPicked` hears it (never for Esc). */
const usePickBody = (purpose: PickPurpose, onPicked: (body: BodyRow) => void) => {
  const [state, setState] = useState<PickState>({ kind: 'idle' })
  useEffect(
    () =>
      onJob((event) => {
        const next = pickEvent(state, purpose, event)
        if (!next) {
          return
        }
        setState(next.state)
        if (next.picked) {
          onPicked(next.picked)
        }
      }),
    [state, purpose, onPicked],
  )
  const pick = () => {
    setState({ kind: 'picking', job: null })
    backend.pickBody(purpose).then(
      ({ job }) =>
        setState((now) =>
          now.kind === 'picking' && now.job === null ? { kind: 'picking', job } : now,
        ),
      (e: Error) => setState({ kind: 'failed', error: e.message }),
    )
  }
  const cancel = () => {
    backend.cancelPick().catch((e: Error) => setState({ kind: 'failed', error: e.message }))
  }
  return { state, pick, cancel }
}

const TIPS: Record<PickPurpose, string> = {
  part: 'Click on a body in the 3D view to select it',
  stock: 'Click on a body in the 3D view to select stock',
}

export interface BodySelectProps {
  purpose: PickPurpose
  /** The body's name, or null for none yet. */
  current: string | null
  disabled?: boolean
  /** Another body's pick is waiting in Fusion. */
  otherPicking?: boolean
  /** Hears this pick start waiting in Fusion, and stop. */
  onPicking?: (picking: boolean) => void
  onPicked: (body: BodyRow) => void
  onCleared: () => void
}

/** The body chosen, on a button that chooses another by clicking it in Fusion; × clears it. */
export const BodySelect = ({
  purpose,
  current,
  disabled = false,
  otherPicking = false,
  onPicking,
  onPicked,
  onCleared,
}: BodySelectProps) => {
  const { state, pick, cancel } = usePickBody(purpose, onPicked)
  const picking = state.kind === 'picking'
  const does = pickButton(state, otherPicking)
  useEffect(() => {
    onPicking?.(picking)
  }, [picking, onPicking])
  // Locked while it waits: the pick ends (the job's no-pick answer puts the button back).
  useEffect(() => {
    if (disabled && picking) {
      cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, picking])
  // Gone while it waits: the pick ends with it.
  const waiting = useRef(false)
  waiting.current = picking
  useEffect(
    () => () => {
      if (waiting.current) {
        backend.cancelPick().catch(() => {})
      }
    },
    [],
  )
  return (
    <div>
      <div className="flex min-w-0 items-center gap-0.5">
        <Tooltip
          tip={picking ? 'Cancel selection' : TIPS[purpose]}
          side="bottom"
          sideOffset={10}
          delay={1000}
        >
          <div className="inline-block min-w-0">
            <Button
              variant={picking ? 'info' : 'secondary'}
              disabled={(disabled && !picking) || does === 'locked'}
              onClick={does === 'cancel' ? cancel : pick}
              className={cn(
                'flex max-w-full min-w-0 items-center gap-1 border-gray-200 pl-2 dark:border-zinc-500',
                {
                  'border-info dark:border-info-lighten/50 border': picking,
                },
              )}
            >
              <CursorClickIcon
                aria-hidden
                className={cn('size-3 shrink-0 text-gray-400 dark:text-zinc-300', {
                  'animate-pulse text-white': picking,
                })}
              />
              <span
                className={cn('truncate text-xs font-medium text-gray-500 dark:text-zinc-300', {
                  'animate-pulse text-white dark:text-zinc-100': picking,
                })}
              >
                {current ?? 'Select'}
              </span>
            </Button>
          </div>
        </Tooltip>
        {current && !picking ? (
          <Tooltip tip="Clear selection" side="bottom" sideOffset={10} delay={1000}>
            <IconButton
              variant="muted"
              aria-label={`Clear the ${purpose} body`}
              disabled={disabled}
              onClick={onCleared}
            >
              <XIcon aria-hidden />
            </IconButton>
          </Tooltip>
        ) : null}
      </div>
      {picking ? (
        <p className="mt-1 text-xs text-blue-600">
          Click the {purpose} body in the Fusion view. Click the button again, or press Esc, to
          cancel.
        </p>
      ) : state.kind === 'failed' ? (
        <p className="mt-1 text-xs text-red-600">{state.error}</p>
      ) : null}
    </div>
  )
}
