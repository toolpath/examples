import { cn, Tooltip } from '@toolpath/ui'
import { useId, useState, type ReactElement } from 'react'
import type { Segment } from './segmented-choice'

/** A choice, sitting in its tooltip's wrapper, which the control divides. */
const CHOICE = 'w-full px-1 py-1.5 text-sm font-medium'

/** How a choice not taken reads, and one that can't be. */
const CHOICE_IDLE =
  'text-gray hover:bg-gray-50 dark:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent aria-disabled:cursor-not-allowed aria-disabled:text-gray-300 aria-disabled:hover:bg-transparent dark:text-zinc-300 dark:disabled:text-zinc-500 dark:aria-disabled:text-zinc-500'

const CHOICE_ON = 'bg-info/15 font-semibold text-info'

export interface ChoiceProps<V extends string> {
  segment: Segment<V>
  taken: boolean
  onPick?: ((value: V) => void) | undefined
  multi: boolean
}

/**
 * One choice. One that can't be taken stays focusable, as `ActionsBar`'s actions do, so its reason
 * is reached from the keyboard and by touch as well as on hover: `aria-disabled`, described by the
 * reason, and a press only shows it.
 */
export const Choice = <V extends string>({
  segment: { value, label, blocked = null },
  taken,
  onPick,
  multi,
}: ChoiceProps<V>): ReactElement => {
  const reasonId = useId()
  // Opened by a press while blocked: a tap has no hover to show the reason on.
  const [pressed, setPressed] = useState(false)
  return (
    <Tooltip
      tip={blocked}
      open={blocked !== null && pressed ? true : undefined}
      onOpenChange={(open, details) => {
        if (!open && !(blocked !== null && details.reason === 'trigger-press')) {
          setPressed(false)
        }
      }}
    >
      <span className="flex">
        <button
          type="button"
          {...(multi ? { 'aria-pressed': taken } : { role: 'radio', 'aria-checked': taken })}
          disabled={!onPick}
          aria-disabled={blocked !== null || undefined}
          aria-describedby={blocked !== null ? reasonId : undefined}
          onClick={() => {
            if (blocked !== null) {
              setPressed(true)
            } else if (multi || !taken) {
              onPick?.(value)
            }
          }}
          className={cn(CHOICE, taken ? CHOICE_ON : CHOICE_IDLE)}
        >
          {label}
        </button>
        {blocked !== null ? (
          <span id={reasonId} className="sr-only">
            {blocked}
          </span>
        ) : null}
      </span>
    </Tooltip>
  )
}
