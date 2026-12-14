import { useEffect } from 'react'

import { backend, type PaletteScreen } from './backend'

/** Where the page is: its screen's usable area and its own window (`availLeft` is Chromium's). */
const paletteScreen = (): PaletteScreen | undefined => {
  if (typeof window === 'undefined' || !window.screen) {
    return undefined
  }
  const screen = window.screen as Screen & { availLeft?: number }
  return {
    screenLeft: screen.availLeft ?? 0,
    screenWidth: screen.availWidth,
    windowLeft: window.screenX,
    windowWidth: window.outerWidth,
  }
}

/**
 * The palette's width for the step shown: narrow on Settings, so the Fusion
 * canvas beside it stays free to pick bodies in; wide on Plan and Review. Asked once a step, when it
 * changes, with the screen it is on: it grows and shrinks from the side nearer the screen's edge and
 * stays on the screen. Fusion leaves a palette as wide as asked, or wider, as the user has it.
 */
export function usePaletteWidth(mode: 'narrow' | 'wide'): void {
  useEffect(() => {
    // Cosmetic: a palette Fusion won't resize (docked, say) stays as it is.
    backend.paletteWidth?.(mode, paletteScreen())?.catch(() => {})
  }, [mode])
}
