import { Tooltip } from '@toolpath/ui'
import type { FC, ReactElement } from 'react'

export interface ItemTipProps {
  tip: string
  children: ReactElement
}

/** A menu item's words with its tooltip beside the menu, as the kit's combobox items have theirs. */
export const ItemTip: FC<ItemTipProps> = ({ tip, children }) => (
  <Tooltip tip={tip} side="right" sideOffset={12}>
    {children}
  </Tooltip>
)
