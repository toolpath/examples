import { cn } from '@toolpath/ui'
import type { FC } from 'react'

export interface SummaryProps {
  text: string
  /**
   * The name giving way before it, up to the summary's cap: what a drop on the row adds ("Add as
   * Frame 3", or "Add to" and a frame's or setup's name). Short of room, the name is cut first; a
   * summary longer than the cap ("Add to" a long name) is cut at it, so the row's ⋯ stays in it.
   */
  whole?: boolean
}

/**
 * A row's one-line summary, muted, at its end. Beside a name sized to its text (Plan Part's setups
 * and frames), short of room it gives way first: the name is cut only once the summary is gone. A
 * name that fills its row (`flex-1`: the part's, the assembly's, Review Plan's setups) gets only
 * the room the summary leaves. Flexbox still hands the name a share of the cut, and a fraction of a
 * pixel is enough to draw its "…", so the factor keeps that share below what a browser lays out.
 * A `whole` summary is the exception: the name gives way to it.
 */
export const Summary: FC<SummaryProps> = ({ text, whole = false }) => (
  <span
    className={cn(
      'text-xs text-gray-300 dark:text-zinc-400',
      whole ? 'max-w-[70%] shrink-0 truncate' : 'min-w-0 max-w-[55%] shrink-[1000000] truncate',
    )}
  >
    {text}
  </span>
)
