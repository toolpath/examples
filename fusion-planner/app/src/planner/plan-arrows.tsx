import { DirectionArrows } from '@toolpath/viewer'
import { normalizePartReport } from '@toolpath/viewer/engine'
import { type FC, useMemo } from 'react'

import type { DirectionColor } from '../quoting/common/direction-colors'
import { plannableDirections } from '../quoting/common/part-directions'
import { planArrows } from '../quoting/viewer/plan-arrows'

const NO_COLORS: ReadonlyArray<DirectionColor> = []

export interface PlanArrowsProps {
  report: unknown
  shown: ReadonlyArray<number>
  /** Each direction's arrow in the colour of the row facing it (`arrowColors`); else its own. */
  colors?: ReadonlyArray<DirectionColor>
}

/** The arrows of the directions shown (by index), each in its row's colour (`colors`). */
export const PlanArrows: FC<PlanArrowsProps> = ({ report, shown, colors = NO_COLORS }) => {
  const shownKey = shown.join(',')
  const arrows = useMemo(() => {
    const analyzed = normalizePartReport(report).candidateDirections
    return planArrows(
      analyzed,
      plannableDirections(analyzed, report),
      shownKey ? shownKey.split(',').map(Number) : [],
      colors,
    )
  }, [report, shownKey, colors])
  return (
    <DirectionArrows
      directions={arrows.directions}
      namedDirections={arrows.unanalyzed}
      shownDirection={arrows.shown}
    />
  )
}
