import { directionColor } from '@toolpath/viewer'

import { UNANALYZED_ARROW_COLOR } from '../viewer/plan-arrows'

/** A direction's palette colour by its index; grey for one not analyzed. */
export const directionPaletteColor = (index: number): number =>
  index < 0 ? UNANALYZED_ARROW_COLOR : directionColor(index)
