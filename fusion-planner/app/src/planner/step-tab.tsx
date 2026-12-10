import { cn, Tabs } from '@toolpath/ui'

export interface StepTabProps {
  value: string
  /** Its place in the steps, from 1. */
  number: number
  label: string
  current: boolean
  /** Why it can't open; null where it can. */
  blocked: string | null
}

/**
 * One step in the steps' bar: its number in a circle, then its name. One size on every step
 * (Settings' were smaller), the one shown on a muted info tint.
 */
export const StepTab = ({ value, number, label, current, blocked }: StepTabProps) => {
  return (
    <Tabs.Tab
      value={value}
      aria-current={current ? 'step' : undefined}
      aria-disabled={blocked !== null || undefined}
      title={blocked ?? undefined}
      className={cn('flex items-center gap-1.5 text-sm', {
        'bg-info-lighten hover:bg-info-lighten dark:bg-info/20 dark:hover:bg-info/20': current,
        'cursor-not-allowed opacity-40 hover:bg-transparent': blocked !== null,
      })}
    >
      <span
        className={cn(
          'inline-flex size-5 items-center justify-center rounded-full text-xs font-semibold',
          current
            ? 'bg-info text-white'
            : 'bg-gray-100 text-gray-500 dark:bg-zinc-700 dark:text-zinc-300',
        )}
      >
        {number}
      </span>
      {label}
    </Tabs.Tab>
  )
}
