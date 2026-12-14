import { ArrowClockwiseIcon, InfoIcon, WarningIcon } from '@phosphor-icons/react'
import { Button, cn } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'

/**
 * What a note is about: a `hint` of what is still to fill in, something about the part or the plan
 * that wants `attention`, or a read that `failed`, which has a Retry where it can be read again.
 */
export type NoteKind = 'hint' | 'attention' | 'failed'

/**
 * Each kind's mark: the attention colour for the plan's workflow, gray for the rest. Only the mark
 * is coloured; red stays DFM's and Not machined's own icons.
 */
const MARK: Record<NoteKind, ReactNode> = {
  hint: (
    <InfoIcon className="mt-0.5 size-4 shrink-0 text-gray-400 dark:text-zinc-400" aria-hidden />
  ),
  attention: (
    <WarningIcon weight="bold" className="mt-0.5 size-4 shrink-0 text-attention" aria-hidden />
  ),
  failed: (
    <ArrowClockwiseIcon
      weight="bold"
      className="mt-0.5 size-4 shrink-0 text-gray-400 dark:text-zinc-400"
      aria-hidden
    />
  ),
}

/** A note's one way out, where the app has one: Retry, Open Folder 2. */
interface NoteAction {
  label: string
  onClick: () => void
}

export interface NoteProps {
  kind: NoteKind
  children: ReactNode
  action?: NoteAction
  role?: 'alert' | 'status'
  className?: string
}

/**
 * One message in a panel, the one way every panel says something: its mark, a short gray
 * sentence, and its action. The colour is in the mark only, so the words read in either theme.
 * A live `role` is the sentence's alone, so the action is never inside what is announced.
 */
export const Note: FC<NoteProps> = ({ kind, children, action, role, className }) => (
  <div
    data-note={kind}
    className={cn('flex items-start gap-1.5 text-sm text-gray-600 dark:text-zinc-300', className)}
  >
    {MARK[kind]}
    <span role={role} className="min-w-0 flex-1">
      {children}
    </span>
    {action ? (
      <Button variant="muted" size="sm" className="shrink-0" onClick={action.onClick}>
        {action.label}
      </Button>
    ) : null}
  </div>
)
