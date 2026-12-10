import { IconButton, Menu, Tooltip } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'

export interface RowMenuTriggerProps {
  label: string
  tip?: string
  children: ReactNode
}

/**
 * A row's menu button: the kit's trigger rendered as the icon button itself, so there is one
 * button named for the row — not a button inside another element that also answers as one.
 */
// The kit's default weight rather than muted: the row's one way into its actions, read at a glance.
export const RowMenuTrigger: FC<RowMenuTriggerProps> = ({ label, tip, children }) => {
  const trigger = (
    <Menu.Trigger
      nativeButton
      render={
        <IconButton aria-label={label} variant="default" size="sm">
          {children}
        </IconButton>
      }
    />
  )
  return tip ? <Tooltip tip={tip}>{trigger}</Tooltip> : trigger
}
