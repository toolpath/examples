import { useThree } from '@react-three/fiber'
import { type FC, useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute } from 'three'

import type { ActionToolpath } from '../quoting/api'
import { TOOLPATH_COLORS } from '../quoting/estimate/toolpath-colors'
import { toolpathLines } from '../quoting/estimate/toolpath-lines'

/*
  Toolpaths over the part, as quoting's View program draws them: each action's moves as line
  segments, the cut blue, the leads green and the links and rapids amber, over the faces. Copied
  from quoting's `viewer/viewer-canvas.tsx` (`Toolpath`, `Toolpaths`), which doesn't export them.
*/

const NO_RAYCAST = () => {}

interface Props {
  geometry: ActionToolpath
}

/** Static toolpath buffers belong to this component, not Three's shared loader cache. */
const Toolpath = ({ geometry }: Props) => {
  const lines = useMemo(() => toolpathLines(geometry), [geometry])
  const built = useMemo(() => {
    const make = (array: Float32Array) => {
      const buffer = new BufferGeometry()
      buffer.setAttribute('position', new Float32BufferAttribute(array, 3))
      return buffer
    }
    return { cut: make(lines.cut), lead: make(lines.lead), rapid: make(lines.rapid) }
  }, [lines])
  useEffect(
    () => () => {
      built.cut.dispose()
      built.lead.dispose()
      built.rapid.dispose()
    },
    [built],
  )
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
    return () => invalidate()
  }, [invalidate, built])
  // Rapids first, cut last, so the material-removing path wins where the three overlap.
  return (
    <>
      {(['rapid', 'lead', 'cut'] as const).map((kind, order) => (
        <lineSegments
          key={kind}
          geometry={built[kind]}
          renderOrder={3 + order}
          raycast={NO_RAYCAST}
        >
          <lineBasicMaterial color={TOOLPATH_COLORS[kind]} transparent depthTest={false} />
        </lineSegments>
      ))}
    </>
  )
}

export interface ToolpathsProps {
  toolpaths?: ReadonlyArray<ActionToolpath>
}

export const Toolpaths: FC<ToolpathsProps> = ({ toolpaths }) =>
  toolpaths && toolpaths.length > 0 ? (
    <>
      {toolpaths.map((geometry, index) => (
        <Toolpath key={index} geometry={geometry} />
      ))}
    </>
  ) : null
