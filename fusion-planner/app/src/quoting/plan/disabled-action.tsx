import { cn, IconButton, Tooltip } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'
import { NOT_YET } from './plan-tree'

export interface DisabledActionProps {
  label: string
  tip?: string | undefined
  className?: string | undefined
  children: ReactNode
}

/** A row's control, shown where it will be and disabled, saying why. */
export const DisabledAction: FC<DisabledActionProps> = ({
  label,
  tip = NOT_YET,
  className,
  children,
}) => (
  <Tooltip tip={tip}>
    <span className={cn('inline-flex shrink-0', className)}>
      <IconButton aria-label={label} variant="muted" size="sm" disabled>
        {children}
      </IconButton>
    </span>
  </Tooltip>
)
