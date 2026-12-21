import type { Workholding } from '@toolpath/plan'
import { HelpPopover } from '@toolpath/ui'
import type { FC } from 'react'
import { SelectField } from '../../planner/select-field'

/**
 * How each of the Engine's workholdings (`WORKHOLDINGS`) reads wherever one is shown, in the
 * order a picker offers them: the default first.
 */
export const WORKHOLDING_LABELS: Record<Workholding, string> = {
  syntheticVise: 'Vise',
  vacuumTable: 'Vacuum table',
  thinAir: 'None',
}

/**
 * What a part is held in with none chosen (saved as null): this app's default. The Engine's own is
 * none (`thinAir`).
 */
export const DEFAULT_WORKHOLDING: Workholding = 'syntheticVise'

/** How a workholding reads: the default's, for none chosen. */
export const workholdingLabel = (value: Workholding | null | undefined): string =>
  WORKHOLDING_LABELS[value ?? DEFAULT_WORKHOLDING]

/** The workholdings as a picker offers them. */
export const WORKHOLDING_CHOICES: ReadonlyArray<{ id: Workholding; name: string }> = (
  ['syntheticVise', 'vacuumTable', 'thinAir'] as const
).map((id) => ({ id, name: WORKHOLDING_LABELS[id] }))

const SELECT_CHOICES = WORKHOLDING_CHOICES.map((choice) => ({
  value: choice.id,
  label: choice.name,
}))

export interface WorkholdingPickerProps {
  value: Workholding
  disabled: boolean
  onChange: (next: Workholding) => void
}

/**
 * How the part is held, picked from the few the Engine has. Quoting's picks it as a machine is
 * (its `ProfilePicker`); the add-in has no profiles, so a plain list (`SelectField`).
 */
export const WorkholdingPicker: FC<WorkholdingPickerProps> = ({ value, disabled, onChange }) => (
  <div className="flex flex-col gap-1.5">
    <span className="flex items-center gap-1 text-xs font-semibold text-gray-600 dark:text-zinc-300">
      Workholding
      <HelpPopover label="About Workholding" size="sm">
        How the part is held in this setup. A Vacuum table turns a 3+2 setup with no tilted features
        into a 3 axis one.
      </HelpPopover>
    </span>
    <SelectField
      label="Workholding"
      choices={SELECT_CHOICES}
      value={value}
      disabled={disabled}
      onChange={(next) => onChange(next as Workholding)}
    />
  </div>
)
