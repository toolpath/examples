import type { FC } from 'react'

import type { Direction } from '../quoting/estimate/setup-direction'
import { PlanViewer, type PlanViewerProps } from './plan-viewer'

const NO_ARROWS: Array<number> = []

export interface ProgramCanvasProps
  extends Omit<PlanViewerProps, 'activeDirection' | 'arrows' | 'partLook' | 'viewDirection'> {
  viewDirection: Direction | null
}

/** The part with the program on it: the plan viewer, turned to the selection, the part always shown. */
export const ProgramCanvas: FC<ProgramCanvasProps> = ({ viewDirection, ...viewer }) => (
  <PlanViewer {...viewer} activeDirection={null} arrows={NO_ARROWS} viewDirection={viewDirection} />
)
