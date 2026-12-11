import { useEffect, useState } from 'react'

import { onPush } from './backend'

/**
 * A count that goes up whenever Fusion may have changed under the palette, saved or not: its
 * toolbar button pressed again with the palette open (the add-in's `shown`), or the palette clicked
 * back into (`focus`, which Fusion's palette doesn't always raise). A page reads what it shows of
 * the document (setups, bodies) again on it, as an effect's dependency (Paul, 2026-12-11: setup
 * edits showed only after a save).
 */
export const useFusionAgain = (): number => {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const again = () => setCount((was) => was + 1)
    window.addEventListener('focus', again)
    const off = onPush('shown', again)
    return () => {
      window.removeEventListener('focus', again)
      off()
    }
  }, [])
  return count
}
