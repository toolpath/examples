import { WarningIcon } from '@phosphor-icons/react'
import { Tooltip } from '@toolpath/ui'
import type { FC } from 'react'
import { splitTip, type Split } from './region-session'

export interface SplitMarkProps {
  splits: ReadonlyArray<Split>
  regions: ReadonlyArray<number>
}

/**
 * A staged row's or chip's mark where Confirm cuts a feature it takes regions from into several
 *: what splits, on hover.
 */
export const SplitMark: FC<SplitMarkProps> = ({ splits, regions }) => {
  const tip = splitTip(splits, regions)
  return tip ? (
    <Tooltip tip={tip}>
      <span className="flex shrink-0 cursor-default">
        <WarningIcon
          weight="fill"
          role="img"
          aria-label={tip}
          className="size-3.5 text-attention"
        />
      </span>
    </Tooltip>
  ) : null
}
