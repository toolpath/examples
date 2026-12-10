import { DirectionArrows } from '@toolpath/viewer'
import { normalizePartReport } from '@toolpath/viewer/engine'
import { type FC, useMemo } from 'react'

import { plannableDirections } from '../quoting/common/part-directions'
import { planArrows } from '../quoting/viewer/plan-arrows'

export interface PlanArrowsProps {
  report: unknown
  shown: ReadonlyArray<number>
}

/** The arrows of the directions shown (by index), each in its direction's colour. */
export const PlanArrows: FC<PlanArrowsProps> = ({ report, shown }) => {
  const shownKey = shown.join(',')
  const arrows = useMemo(() => {
    const analyzed = normalizePartReport(report).candidateDirections
    return planArrows(
      analyzed,
      plannableDirections(analyzed, report),
      shownKey ? shownKey.split(',').map(Number) : [],
      [],
    )
  }, [report, shownKey])
  return (
    <DirectionArrows
      directions={arrows.directions}
      namedDirections={arrows.unanalyzed}
      shownDirection={arrows.shown}
    />
  )
}
