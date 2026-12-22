import { Html, Line } from '@react-three/drei'
import { EXCLUDE_FROM_FRAME, useContentBox } from '@toolpath/viewer'
import { useEffect, useMemo, useRef, type FC } from 'react'
import { DoubleSide, type Group } from 'three'
import {
  capGeometry,
  capTurn,
  frameLine,
  reachMarkers,
  reachSphere,
  type TiltReach,
} from './tilt-reach'
import { ReachBadge } from './reach-badge'

/** Furniture, not part: left out when the camera fits the part. */
const FURNITURE = { [EXCLUDE_FROM_FRAME]: true }

/** How much of the cap's colour shows: the part stays readable through it. */
const CAP_OPACITY = 0.22

/**
 * A 3+2 setup's reach round the part (`TiltReach`): the section of a sphere its tool reaches,
 * translucent in its colour, a line from the part to a numbered marker, in the frame's colour,
 * for each of its frames, and machine Z's (`reachMarkers`); a frame drawn alone, no cap. Owns its
 * cap's geometry, and lets it go.
 */
interface Props {
  reach: TiltReach
}

export const TiltReachView: FC<Props> = ({ reach }) => {
  const frame = useRef<Group>(null)
  const box = useContentBox({ frame })
  const geometry = useMemo(() => capGeometry(reach.maxTiltDeg), [reach.maxTiltDeg])
  useEffect(() => () => geometry?.dispose(), [geometry])
  const { x, y, z } = reach.direction
  const turn = useMemo(() => capTurn({ x, y, z }), [x, y, z])
  const sphere = box.isEmpty() ? null : reachSphere(box)
  return (
    <group ref={frame} userData={FURNITURE}>
      {sphere && geometry && !reach.alone ? (
        <mesh
          geometry={geometry}
          position={sphere.center}
          quaternion={turn}
          scale={sphere.radius}
          renderOrder={2}
        >
          <meshBasicMaterial
            color={reach.color}
            transparent
            opacity={CAP_OPACITY}
            side={DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ) : null}
      {sphere
        ? reachMarkers(reach).map(({ direction, label, color, z, look }, at) => {
            const [from, to] = frameLine(box, sphere, direction)
            return (
              <group key={at}>
                <Line points={[from, to]} color={color} lineWidth={look === 'open' ? 3 : 2} />
                <Html position={to} center zIndexRange={[10, 0]}>
                  <ReachBadge label={label} z={z} color={color} look={look} />
                </Html>
              </group>
            )
          })
        : null}
    </group>
  )
}
