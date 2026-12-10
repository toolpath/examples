import { usePartContext } from '@toolpath/viewer'
import { useEffect, useMemo } from 'react'

import { timed, timing } from '../backend/diagnostics'
import type { FaceGraph } from '../quoting/plan/face-path'
import { faceGraphOf } from '../quoting/viewer/face-graph'

export interface FaceGraphReportProps {
  onGraph: (graph: FaceGraph) => void
}

/** Hands the page the part's face graph once its mesh is in: which faces touch which. */
export const FaceGraphReport = ({ onGraph }: FaceGraphReportProps) => {
  const { model, geometry } = usePartContext()
  const graph = useMemo(() => {
    const position = geometry.getAttribute('position')
    if (!position) {
      return null
    }
    // From the palette opening to the part's mesh in, then its face graph.
    timing('part mesh on screen (since palette opened)', performance.now() / 1000)
    return timed('face graph', () => faceGraphOf(geometry, model.regions, position))
  }, [model, geometry])
  useEffect(() => {
    if (graph) {
      onGraph(graph)
    }
  }, [graph, onGraph])
  return null
}
