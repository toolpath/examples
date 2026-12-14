import { Switch, Tooltip } from '@toolpath/ui'
import { useId, type FC } from 'react'

/** Why the switch waits for a folder: with none, Toolpath makes every folder. */
const NO_FOLDER = 'With no folder, Toolpath makes every folder'

export interface AddedFoldersSwitchProps {
  /** As the plan sends it (`additionalDirectionsSent`): with no folder, always on. */
  mayAdd: boolean
  /** With none, Toolpath must add them, so it can't be turned off. */
  hasFolders: boolean
  /** Why it can't be changed — the plan locked, or not analyzed by region; null otherwise. */
  lockedTip: string | null
  onChange: (mayAdd: boolean) => void
}

/**
 * Whether Toolpath may add folders after the plan's own, at the foot of Plan Part's folder list,
 * where they would be added. Off, the plan states that it adds none (`additionalDirections: []`).
 */
export const AddedFoldersSwitch: FC<AddedFoldersSwitchProps> = ({
  mayAdd,
  hasFolders,
  lockedTip,
  onChange,
}) => {
  const label = useId()
  // Why it can't be changed, on its tooltip: locked, or with no folder, every folder Toolpath's.
  const reason = lockedTip ?? (hasFolders ? null : NO_FOLDER)
  return (
    <div
      data-tour="plan-may-add"
      className="flex shrink-0 items-center gap-2 border-t border-gray-100 px-3 py-1.5 dark:border-zinc-800"
    >
      <Tooltip tip={reason}>
        <span className="inline-flex">
          <Switch
            checked={mayAdd}
            disabled={reason !== null}
            aria-labelledby={label}
            onCheckedChange={(checked) => onChange(checked)}
            className="h-4 w-7 [&>[data-thumb]]:size-3 [&>[data-thumb]]:translate-x-0.5 [&>[data-thumb][data-checked]]:translate-x-3.5"
          />
        </span>
      </Tooltip>
      <div className="min-w-0 text-xs">
        <div id={label} className="font-medium text-gray-700 dark:text-zinc-100">
          Toolpath may add folders
        </div>
      </div>
    </div>
  )
}
