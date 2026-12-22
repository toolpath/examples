import { type ReactNode, useLayoutEffect, useRef } from 'react'

import { ResizablePanel } from '../quoting/common/resizable-panel'

/**
 * The right column of the Plan and Review steps: one width for both, dragged from its left edge
 * and remembered (`ResizablePanel`, id `right-column`), as the left column is (`LEFT_COLUMN`).
 * Double-click the edge for the default, the old fixed `w-80`.
 */
export const RIGHT_COLUMN = { defaultWidth: 320, minWidth: 280, maxWidth: 640 } as const

export interface RightColumnFrameProps {
  onWidth: (width: number) => void
  children: ReactNode
}

/**
 * The column floating over the part's right side: its boxes. The step's actions are in the step
 * bar above (`StepHeader`), not here. Clicks between the boxes reach the part. `onWidth` hears the
 * width it covers, so what is centred over the rest of the part (the view toggle) stays centred as
 * it is dragged — and 0 while it shows no box, so that centres over the whole part.
 */
export const RightColumnFrame = ({ onWidth, children }: RightColumnFrameProps) => {
  const aside = useRef<HTMLElement>(null)
  const boxes = useRef<HTMLDivElement>(null)
  const heard = useRef(onWidth)
  heard.current = onWidth
  useLayoutEffect(() => {
    const element = aside.current
    const content = boxes.current
    if (!element || !content) {
      return
    }
    // A box that renders nothing leaves no element, so empty is read off the DOM, not `children`.
    const tell = () =>
      heard.current(content.childElementCount === 0 ? 0 : element.getBoundingClientRect().width)
    tell()
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(tell)
    resized?.observe(element)
    const changed = new MutationObserver(tell)
    changed.observe(content, { childList: true })
    return () => {
      resized?.disconnect()
      changed.disconnect()
    }
  }, [])
  return (
    <aside ref={aside} className="pointer-events-none absolute inset-y-0 right-0 z-20 flex">
      <ResizablePanel id="right-column" side="right" {...RIGHT_COLUMN} widthOnly>
        <div
          ref={boxes}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 [&>*]:pointer-events-auto"
        >
          {children}
        </div>
      </ResizablePanel>
    </aside>
  )
}
