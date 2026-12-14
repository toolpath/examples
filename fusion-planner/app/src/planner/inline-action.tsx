import { Button } from '@toolpath/ui'
import type { ReactNode } from 'react'

export interface InlineActionProps {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}

/**
 * An action inside a sentence of a note (Refresh, List every … library, Use <material>): Toolpath
 * UI's small muted button, kept on the line. The Button is a flex box, so it sits in an inline one.
 */
export const InlineAction = ({ children, disabled, onClick }: InlineActionProps) => {
  return (
    <span className="mx-0.5 inline-flex align-middle">
      <Button variant="muted" size="sm" disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    </span>
  )
}
