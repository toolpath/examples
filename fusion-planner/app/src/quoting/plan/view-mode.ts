import { useState } from 'react'
import type { ViewerTheme } from '@toolpath/viewer'

/*
  What the Plan page paints the part by: one view at a time, never two at once.

  - Selected: only what is selected, staged or open — an open folder's own work in its colour, a
    tray's regions, a feature picked, the Not machined list's faces — the rest of the part bare.
  - Directions: every folder's — in Review Plan, every setup's — work in its direction's colour.
  - DFM: the DFM flags, and the faces Toolpath's plan leaves in red.
  - Not Machined: only the faces Toolpath's plan leaves, red, and what is selected, the rest of
    the part hidden.

  The view is the user's: the page opens on Selected, and only the toggle — or the exploded
  part's Rules switch — changes it. Opening, selecting or picking anything, the Not machined list
  among them, leaves it as it is. A view the page doesn't offer — DFM or Not Machined in Plan
  Part — shows as Selected, and comes back with Review Plan. DFM is never a view the page lands on
  by itself.
*/

export type ViewMode = 'selected' | 'directions' | 'dfm' | 'notMachined'

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  selected: 'Selected',
  directions: 'Directions',
  dfm: 'Rules',
  notMachined: 'Not Machined',
}

/** The views the toggle offers, always all of them: Review Plan's four, Plan Part's two. */
export const viewModesOf = ({ results }: { results: boolean }): Array<ViewMode> =>
  results ? ['selected', 'directions', 'dfm', 'notMachined'] : ['selected', 'directions']

/** A selection's two colours on the part: what is selected, and what a click would take. */
interface SelectionColors {
  picked: number
  hover: number
}

/**
 * Toolpath's teal (the theme's `info`, #6bb0b3, which the viewer also outlines a section cut in),
 * clear of DFM's orange, amber and red. The add-in's change: quoting paints this blue-600
 *.
 */
const TEAL: SelectionColors = { picked: 0x6bb0b3, hover: 0xadd3d5 }

/**
 * The selection's colours where a view changes them: teal under DFM, whose flags are warm.
 * Elsewhere none, and the viewer keeps its own orange.
 */
export const selectionColorsOf = (mode: ViewMode): SelectionColors | undefined =>
  mode === 'dfm' ? TEAL : undefined

/** The viewer's theme for them: its picks, a feature selected and hover alike. */
export const selectionTheme = (
  colors: SelectionColors | undefined,
): Partial<ViewerTheme> | undefined =>
  colors ? { picked: colors.picked, highlight: colors.picked, hover: colors.hover } : undefined

/** The view shown: the one chosen, where the page offers it, else Selected. */
export const shownViewMode = (chosen: ViewMode, offered: ReadonlyArray<ViewMode>): ViewMode =>
  offered.includes(chosen) ? chosen : 'selected'

/** The page's view: chosen on the toggle and kept, whatever is opened or selected. */
export const useViewMode = (
  offered: ReadonlyArray<ViewMode>,
): { mode: ViewMode; choose: (mode: ViewMode) => void } => {
  const [chosen, choose] = useState<ViewMode>('selected')
  return { mode: shownViewMode(chosen, offered), choose }
}
