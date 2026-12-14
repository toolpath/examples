import type { DropAt } from '@toolpath/plan'

/**
 * The tree's part row: its key, its drop target's id, and as the page's open id the part active, its
 * summary shown. No folder has it as an id.
 */
export const PART_ROW = 'part'

/**
 * What the page's `openId` holds while Ignore (Mark done) is open: in Plan Part not a folder, but
 * held for its Save as one is, and left the same way; in Review Plan only to see what is ignored,
 * nothing held. No folder has it as an id.
 */
export const MARK_DONE = 'markDone'

/** What `openId` holds while Toolpath Decides' panel (Open, in the code) is up: like Ignore's. */
export const OPEN_REGIONS = 'openRegions'

/** What `openId` holds while the Holes box is up: a tray box, like Ignore's. */
export const HOLES = 'holes'

/** A drop at the top of the tree, first or last among the setups: the part row's. */
type TopDrop = Exclude<DropAt, { id: string }>

/** Whether a drop is on the part row: at the top of the tree, with no folder named. */
export const isTopDrop = (at: DropAt): at is TopDrop => !('id' in at)

/** The tree row a drop is on: the folder it names, or the part row for a drop at the top. */
export const dropRowOf = (at: DropAt): string => (isTopDrop(at) ? PART_ROW : at.id)
