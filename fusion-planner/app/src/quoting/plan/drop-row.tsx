import type { ComponentProps, FC } from 'react'
import { useTreeDropTarget } from './use-folder-drag'

export interface DropRowProps extends ComponentProps<'div'> {
  id: string
}

/** A row things can be dropped on: the part's, so a carried row can be refused there. */
export const DropRow: FC<DropRowProps> = ({ id, ...props }) => (
  <div ref={useTreeDropTarget(id)} {...props} />
)
