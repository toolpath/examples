import type { ReactElement } from 'react'
import { Choice } from './choice'

/** One choice of a segmented control: its value, its words, and why it can't be taken, if it can't. */
export interface Segment<V extends string = string> {
  value: V
  label: string
  /** Why it can't be taken now: it is disabled and says so on hover and focus. */
  blocked?: string | null | undefined
}

/** The choices side by side, a rule between each. */
const CHOICES =
  'grid overflow-hidden rounded border border-gray-100 dark:border-zinc-800 [&>*:not(:first-child)]:border-l [&>*:not(:first-child)]:border-gray-100 dark:[&>*:not(:first-child)]:border-zinc-800'

export interface SegmentedChoiceProps<V extends string> {
  label: string
  segments: ReadonlyArray<Segment<V>>
  /** Whether a choice is taken. */
  on: (value: V) => boolean
  /** A choice pressed: taken, or — `multi` — turned on or off. */
  onPick?: ((value: V) => void) | undefined
  multi?: boolean | undefined
}

/**
 * Choices side by side, as one control: a setup's Process Type, a machine's supported processes.
 * One taken at a time (`multi` off: a radio group), or each on or off by itself (`multi`: toggle
 * buttons, `aria-pressed`). Read-only without `onPick`.
 */
export const SegmentedChoice = <V extends string>({
  label,
  segments,
  on,
  onPick,
  multi = false,
}: SegmentedChoiceProps<V>): ReactElement => (
  <div
    role={multi ? 'group' : 'radiogroup'}
    aria-label={label}
    className={CHOICES}
    style={{ gridTemplateColumns: `repeat(${segments.length}, minmax(0, 1fr))` }}
  >
    {segments.map((segment) => (
      <Choice
        key={segment.value}
        segment={segment}
        taken={on(segment.value)}
        onPick={onPick}
        multi={multi}
      />
    ))}
  </div>
)
