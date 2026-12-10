import { CaretUpDownIcon } from '@phosphor-icons/react'
import { cn, Combobox } from '@toolpath/ui'

/*
  A choice of one from a short list, drawn with Toolpath UI's Combobox (Toolpath
  UI elements everywhere) in place of a native <select>: the Material and the Part body in
  Settings. The trigger looks like the thread picker's (quoting's `plan/threads.tsx`), full width.
*/

/** A field's trigger: this picker's, and Settings' Tool libraries line. */
export const TRIGGER =
  'flex h-8 w-full min-w-0 items-center gap-1 rounded-md border border-gray-200 bg-white px-2 text-left text-sm text-gray-600 outline-none focus-visible:border-info focus-visible:ring-1 focus-visible:ring-info/75 disabled:cursor-not-allowed disabled:bg-gray-50 dark:disabled:bg-zinc-800 disabled:text-gray-300 dark:disabled:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100'

interface SelectChoice {
  value: string
  label: string
}

export interface SelectFieldProps {
  /** Its accessible name: the Section's label. */
  label: string
  choices: ReadonlyArray<SelectChoice>
  /** The value chosen, or null for none yet (the placeholder shows). */
  value: string | null
  placeholder?: string
  disabled?: boolean
  onChange: (value: string) => void
}

export const SelectField = ({
  label,
  choices,
  value,
  placeholder,
  disabled = false,
  onChange,
}: SelectFieldProps) => {
  const chosen = choices.find((each) => each.value === value) ?? null
  return (
    <Combobox<SelectChoice>
      items={choices as Array<SelectChoice>}
      value={chosen}
      onValueChange={(next) => {
        if (next && next.value !== value) {
          onChange(next.value)
        }
      }}
      itemToStringLabel={(each) => each?.label ?? ''}
      itemToStringValue={(each) => each?.value ?? ''}
      isItemEqualToValue={(a, b) => a?.value === b?.value}
      disabled={disabled}
      size="md"
      variant="secondary"
    >
      <Combobox.Trigger nativeButton aria-label={label} className={TRIGGER}>
        <span className={cn('min-w-0 truncate', !chosen && 'text-gray-400 dark:text-zinc-400')}>
          {chosen ? chosen.label : (placeholder ?? 'Choose…')}
        </span>
        <Combobox.Icon className="ml-auto shrink-0">
          <CaretUpDownIcon
            weight="bold"
            className="size-3.5 text-gray-300 dark:text-zinc-400"
            aria-hidden
          />
        </Combobox.Icon>
      </Combobox.Trigger>
      <Combobox.Popover>
        <Combobox.List>
          {(each: SelectChoice) => (
            <Combobox.Item key={each.value} value={each}>
              {each.label}
            </Combobox.Item>
          )}
        </Combobox.List>
      </Combobox.Popover>
    </Combobox>
  )
}
