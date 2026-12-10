import { threeQuarterDirection, useViewerControls } from '@toolpath/viewer'
import { engineGeometryCache, normalizePartReport } from '@toolpath/viewer/engine'
import { Box3, type Object3D, Vector3 } from 'three'
import { useEffect, useMemo, useRef } from 'react'

import type { RegionFrameRequest } from '../quoting/estimate/part-viewer'

/** How much of the part a feature zoomed to is seen among: `frameBox`'s `minShare`. */
const FEATURE_CONTEXT = 0.4

export interface RegionFrameProps {
  report: unknown
  request: RegionFrameRequest
}

/**
 * Zooms to faces when asked: the bounds of their triangles, as the part is held now, turning to the
 * side asked for. Quoting's `RegionFrame` (viewer/viewer-canvas.tsx).
 */
export const RegionFrame = ({ report, request }: RegionFrameProps) => {
  const part = useMemo(() => normalizePartReport(report), [report])
  const controls = useViewerControls()
  const anchor = useRef<Object3D>(null)
  useEffect(() => {
    const resource = engineGeometryCache.get(part)
    const position = resource.geometry?.getAttribute('position')
    if (!anchor.current || !position) {
      return
    }
    // The mesh is non-indexed: triangle t is vertices 3t to 3t + 2.
    const box = new Box3()
    const point = new Vector3()
    for (const region of request.regions) {
      const range = part.regionIndex.rangeForRegion(region)
      if (!range) {
        continue
      }
      for (let vertex = range.start * 3; vertex < range.end * 3; vertex += 1) {
        box.expandByPoint(point.fromBufferAttribute(position, vertex))
      }
    }
    if (box.isEmpty()) {
      return
    }
    anchor.current.updateWorldMatrix(true, false)
    const toWorld = anchor.current.matrixWorld
    controls.frameBox(box.applyMatrix4(toWorld), {
      direction: request.look
        ? threeQuarterDirection(request.look).transformDirection(toWorld)
        : undefined,
      minShare: FEATURE_CONTEXT,
    })
  }, [request, part, controls])
  return <group ref={anchor} />
}
