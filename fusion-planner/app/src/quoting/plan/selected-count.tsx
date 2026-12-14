import { Tooltip } from '@toolpath/ui'
import type { FC } from 'react'
import { plural } from './region-session'

/** What a click on the part does to a selection, drawing a feature (Create/Edit, Editing) or not. */
const DRAWING_TIP =
  'Click a region on the part to add it and the regions between it and the selection, or to drop it. Alt-click takes the region alone; Shift-click takes its feature.'
const TRAY_TIP = 'Click a region on the part to add or drop it; Shift-click takes its feature.'

export interface SelectedCountProps {
  regions: ReadonlyArray<number>
  drawing?: boolean
  /** Its name as a tour's anchor (`data-tour`). */
  tour?: string
}

/**
 * How many regions are selected, its tooltip how a click on the part changes that: drawing a
 * feature, a click also takes the regions between.
 */
export const SelectedCount: FC<SelectedCountProps> = ({ regions, drawing = false, tour }) => (
  <Tooltip tip={drawing ? DRAWING_TIP : TRAY_TIP}>
    <span data-tour={tour} className="text-gray dark:text-zinc-300">
      {regions.length > 0
        ? `${plural(regions.length, 'region')} selected`
        : 'No regions selected yet.'}
    </span>
  </Tooltip>
)
