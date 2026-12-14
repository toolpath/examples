import { XIcon } from '@phosphor-icons/react'
import { IconButton } from '@toolpath/ui'

import { backend } from '../backend/backend'

/**
 * The palette's own close: Fusion's title-bar Close is turned off (`showCloseButton`), so this ×
 * at the top right hides the palette. Hidden, not closed: the toolbar button brings it back as it was.
 */
export const ClosePaletteButton = () => (
  <IconButton
    variant="muted"
    size="md"
    aria-label="Close"
    onClick={() => {
      backend.closePalette().catch(() => {})
    }}
  >
    <XIcon aria-hidden />
  </IconButton>
)
