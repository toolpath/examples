import { Switch, Tooltip } from '@toolpath/ui'
import { useId, type FC } from 'react'

export interface MayAddSetupsSwitchProps {
  value: boolean
  locked: string | null
  onChange: (mayAddSetups: boolean) => void
}

/**
 * Whether Toolpath may add setups after the part's own, at the foot of Plan Part's tree, its name
 * cut short before the buttons beside it are; `locked`, why the plan can't be changed now, or null.
 */
export const MayAddSetupsSwitch: FC<MayAddSetupsSwitchProps> = ({ value, locked, onChange }) => {
  const label = useId()
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-sm">
      <Tooltip tip={locked}>
        {/* Wrapped: a disabled switch fires no pointer events for the tooltip. */}
        <span className="inline-flex shrink-0">
          <Switch
            checked={value}
            disabled={locked !== null}
            aria-labelledby={label}
            onCheckedChange={(checked) => onChange(checked)}
          />
        </span>
      </Tooltip>
      <span id={label} className="min-w-0 truncate font-medium text-gray-700 dark:text-zinc-100">
        Toolpath may add setups
      </span>
    </div>
  )
}
