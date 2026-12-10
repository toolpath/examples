import { useThree } from '@react-three/fiber'
import { ExtendedCameraControls } from '@toolpath/viewer'
import { useEffect } from 'react'

import { buttonsFor, type MouseButtons, onMac } from './fusion-mouse'
import type { Navigation } from '../backend/types'

const ACTIONS = {
  none: ExtendedCameraControls.ACTION.NONE,
  rotate: ExtendedCameraControls.ACTION.ROTATE,
  truck: ExtendedCameraControls.ACTION.TRUCK,
  zoom: ExtendedCameraControls.ACTION.ZOOM,
} as const

export interface FusionMouseProps {
  scheme: Navigation['controls']
}

/**
 * The buttons as Fusion has them (`fusion-mouse.ts`): set from the keys held as a button goes down,
 * and held for the drag — the controls re-read their buttons on every move, and the viewer's own
 * key tracking would otherwise change them mid-drag (and, on a Mac, read the wrong key).
 */
export const FusionMouse = ({ scheme }: FusionMouseProps) => {
  const controls = useThree((state) => state.controls) as ExtendedCameraControls | null
  const element = useThree((state) => state.gl.domElement)
  useEffect(() => {
    const room = element.parentElement
    if (!controls || !room) {
      return
    }
    const mac = onMac()
    let held: MouseButtons | null = null
    const pin = () => {
      if (held) {
        controls.mouseButtons.left = ACTIONS[held.left]
        controls.mouseButtons.middle = ACTIONS[held.middle]
        controls.mouseButtons.right = ACTIONS[held.right]
      }
    }
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') {
        return
      }
      held = buttonsFor(scheme, event, mac)
      pin()
    }
    const onUp = (event: PointerEvent) => {
      if (event.buttons === 0) {
        held = null
      }
    }
    // Capture, so each is in place before the controls read the buttons.
    room.addEventListener('pointerdown', onDown, { capture: true })
    const doc = element.ownerDocument
    doc.addEventListener('pointermove', pin, { capture: true })
    doc.addEventListener('pointerup', onUp, { capture: true })
    return () => {
      room.removeEventListener('pointerdown', onDown, { capture: true })
      doc.removeEventListener('pointermove', pin, { capture: true })
      doc.removeEventListener('pointerup', onUp, { capture: true })
    }
  }, [controls, element, scheme])
  return null
}
