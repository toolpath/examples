import { useEffect, useRef } from 'react'

import { onPush } from './backend'

/**
 * Calls `again` whenever Fusion may have changed under the palette, saved or not: its toolbar
 * button pressed again with the palette open (the add-in's `shown`), or the palette clicked back
 * into (`focus`, which Fusion's palette doesn't always raise). What the page read of the document
 * (setups, bodies) is then read again (Paul, 2026-12-11: setup edits showed only after a save).
 */
export const useFusionAgain = (again: () => void): void => {
  const latest = useRef(again)
  latest.current = again
  useEffect(() => {
    const call = () => latest.current()
    window.addEventListener('focus', call)
    const off = onPush('shown', call)
    return () => {
      window.removeEventListener('focus', call)
      off()
    }
  }, [])
}
