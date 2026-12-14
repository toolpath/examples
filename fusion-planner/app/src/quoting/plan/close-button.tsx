import { XIcon } from '@phosphor-icons/react'
import { IconButton, Tooltip } from '@toolpath/ui'
import type { FC } from 'react'

export interface CloseButtonProps {
  label: string
  onClick: () => void
}

/** A box's ✕. */
export const CloseButton: FC<CloseButtonProps> = ({ label, onClick }) => (
  <Tooltip tip={label}>
    <IconButton aria-label={label} variant="muted" size="lg" onClick={onClick}>
      <XIcon weight="bold" />
    </IconButton>
  </Tooltip>
)
