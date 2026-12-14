import { useContentBox } from '@toolpath/viewer'
import { Box3, type Object3D } from 'three'
import { type FC, type RefObject, useEffect } from 'react'

export interface MeasureContentProps {
  onBox: (box: Box3) => void
  frame?: RefObject<Object3D | null>
}

/**
 * The content's bounds, measured once it has any (`useContentBox`), handed up: in `frame`'s own
 * coordinates where given, else the scene's. Quoting's `MeasureContent` (viewer/viewer-canvas.tsx), unchanged.
 */
export const MeasureContent: FC<MeasureContentProps> = ({ onBox, frame }) => {
  const box = useContentBox(frame ? { frame } : undefined)
  useEffect(() => {
    if (!box.isEmpty()) {
      onBox(box)
    }
  }, [box, onBox])
  return null
}
