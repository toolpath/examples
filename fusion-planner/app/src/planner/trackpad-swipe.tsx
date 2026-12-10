import { useThree } from '@react-three/fiber'
import { ExtendedCameraControls } from '@toolpath/viewer'
import { useEffect } from 'react'

import { onMac, swipeFor } from './fusion-mouse'
import type { Navigation } from '../backend/types'

export interface TrackpadSwipeProps {
  scheme: Navigation['controls']
}

/**
 * Orbit and pan by a trackpad's two-finger swipe with a key held (`swipeFor`): the trackpad has no
 * middle button. Moves as a drag would, so the part follows the fingers.
 */
export const TrackpadSwipe = ({ scheme }: TrackpadSwipeProps) => {
  const controls = useThree((state) => state.controls) as ExtendedCameraControls | null
  const element = useThree((state) => state.gl.domElement)
  useEffect(() => {
    const room = element.parentElement
    if (!controls || !room) {
      return
    }
    const mac = onMac()
    const onWheel = (event: WheelEvent) => {
      const action = swipeFor(scheme, event, mac)
      if (!action) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const { width, height } = element.getBoundingClientRect()
      if (action === 'orbit') {
        controls.orbitBy(-event.deltaX, -event.deltaY, Math.min(width, height))
      } else {
        controls.panBy(-event.deltaX, -event.deltaY, { width, height })
      }
    }
    // Capture, before the controls hear it as a zoom.
    room.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => room.removeEventListener('wheel', onWheel, { capture: true })
  }, [controls, element, scheme])
  return null
}
