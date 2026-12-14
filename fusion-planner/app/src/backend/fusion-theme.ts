import { useSyncExternalStore } from 'react'

/*
  Light or dark, as Fusion is (Preferences > General > theme). The add-in decides: the palette's URL
  says it for the first paint (`index.html` sets the `dark` class before React), `get_state` says it
  on connecting, and a `theme` push says it again whenever Fusion changes. Nothing here follows the
  operating system or stores a choice: Fusion's theme is the one setting.
*/

let dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
const listeners = new Set<() => void>()

/** Fusion is light or dark: the page follows, and so does every `useDark`. */
export const setDark = (next: boolean): void => {
  document.documentElement.classList.toggle('dark', next)
  if (next === dark) {
    return
  }
  dark = next
  for (const listener of listeners) {
    listener()
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether the palette is dark, for what draws its own colours (a tool's drawing). */
export const useDark = (): boolean => useSyncExternalStore(subscribe, () => dark)
