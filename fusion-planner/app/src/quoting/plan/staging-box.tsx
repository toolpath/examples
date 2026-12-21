import { cn } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'
import { Note } from '../common/note'

/** A right-column box's section label: "Plan", "Selection Mode", "Frames". */
export const LABEL =
  'text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-zinc-400'

export interface StagingBoxProps {
  nudging: boolean
  label: string
  /** Its name as a tour's anchor (`data-tour`). */
  tour?: string | undefined
  children: ReactNode
}

/** A staging box: teal, or the attention colour for a moment with "Confirm or Discard first.". */
export const StagingBox: FC<StagingBoxProps> = ({ nudging, label, tour, children }) => (
  <div
    role="group"
    aria-label={label}
    data-tour={tour}
    data-nudging={nudging || undefined}
    className={cn(
      'mx-3 mb-3 flex flex-col gap-2 rounded-lg p-3 text-sm',
      nudging ? 'border-2 border-attention' : 'border border-info/60',
    )}
  >
    {nudging ? (
      <Note kind="attention" className="font-semibold">
        Confirm or Discard first.
      </Note>
    ) : null}
    {children}
  </div>
)
