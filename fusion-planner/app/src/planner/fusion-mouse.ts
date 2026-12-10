import type { ControlScheme } from '@toolpath/viewer'

/*
  What each mouse button does in the palette's view, decided as Fusion decides it: from the keys
  held as the button goes down, for the whole drag. The viewer (@toolpath/viewer) instead tracks
  Shift and Ctrl through key events and re-reads its buttons on every move, which on a Mac goes
  wrong two ways: Fusion's "Ctrl" there is Cmd (Option too, on a Windows keyboard's Alt key), so
  Cmd + middle pans in Fusion and orbited here; and macOS drops key-ups while Cmd is held, so a key
  the viewer thinks is still down left it stuck in another action. `useFusionMouse` (plan-viewer)
  sets the buttons from each press and holds them until the button comes up.

  Only the schemes whose buttons depend on a key are decided here, as the viewer's own table
  (`resolveControlScheme`) has them, the key read the platform's way; the rest are left to it.
*/

export type MouseAction = 'none' | 'rotate' | 'truck' | 'zoom'

export interface MouseButtons {
  left: MouseAction
  middle: MouseAction
  right: MouseAction
}

interface HeldKeys {
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

/** Where the palette says it runs: `navigator`'s platform and user agent. */
interface Platform {
  platform?: string
  userAgent?: string
}

/**
 * Whether the palette runs on a Mac, where Fusion's Ctrl is Cmd. Read from the platform first:
 * Fusion's palette gives a user agent of its own, `Neutron/2707.1.23`, with no "Mac" in it.
 */
export const onMac = (
  where: Platform = typeof navigator === 'undefined' ? {} : navigator,
): boolean => /Mac/i.test(where.platform ?? '') || /Mac/i.test(where.userAgent ?? '')

/** Fusion's Ctrl, as held: Ctrl on Windows; Cmd or Option on a Mac. */
export const fusionCtrl = (keys: HeldKeys, mac: boolean): boolean =>
  mac ? keys.metaKey || keys.altKey : keys.ctrlKey

/** What the buttons do for a press with `keys` held, under `scheme`; null where the viewer decides. */
export const buttonsFor = (
  scheme: ControlScheme,
  keys: HeldKeys,
  mac: boolean,
): MouseButtons | null => {
  const shift = keys.shiftKey
  const ctrl = fusionCtrl(keys, mac)
  switch (scheme) {
    case 'fusion':
    case 'inventor':
      return { left: 'none', middle: shift ? 'rotate' : 'truck', right: 'none' }
    case 'solidworks':
      return { left: 'none', middle: shift ? 'zoom' : ctrl ? 'truck' : 'rotate', right: 'none' }
    case 'tinkercad':
      return { left: 'none', middle: 'none', right: shift ? 'truck' : 'rotate' }
    case 'powermill':
      return { left: 'none', middle: shift ? 'truck' : 'rotate', right: 'none' }
    default:
      return null
  }
}

type SwipeAction = 'orbit' | 'pan'

/**
 * What a two-finger swipe with `keys` held does, under `scheme`, where the trackpad has no middle
 * button to orbit or pan with: Shift orbits, as in the viewer's Fusion scheme; Fusion's Ctrl on a Mac (Cmd
 * or Option) pans, as with its middle button in SolidWorks' (Alt on Windows, where Ctrl is the
 * pinch's). A plain swipe or a pinch (a wheel event with ctrl) stays a zoom, so the mouse's wheel is as it was. Null where the swipe is left to
 * the viewer: always under Fusion's and Inventor's schemes, whose wheel does this already.
 */
export const swipeFor = (
  scheme: ControlScheme,
  keys: HeldKeys,
  mac: boolean,
): SwipeAction | null => {
  // A pinch comes as a wheel event with ctrl, on Windows as on a Mac: it stays a zoom.
  if (scheme === 'fusion' || scheme === 'inventor' || keys.ctrlKey) {
    return null
  }
  return keys.shiftKey ? 'orbit' : (mac ? fusionCtrl(keys, mac) : keys.altKey) ? 'pan' : null
}
