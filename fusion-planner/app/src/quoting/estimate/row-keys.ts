/**
 * What a key does to the estimate row that has focus, apart from Up, Down, Home and End, which move
 * between rows and belong to the table (`onListKeyDown`).
 *
 *  - **Space** ticks or clears the row's checkbox, as a checklist does.
 *  - **Enter** opens or closes a row with lines under it, and selects or lets go of any other row,
 *    as a click does.
 *  - **Right** opens a closed row, and **Left** closes an open one, as a tree's folder does.
 *
 * Space and Enter count only on the row itself. Pressed on a button inside it — expand, add,
 * remove — the key presses that button.
 */
type RowKeyAction = 'toggleOpen' | 'toggleEnabled' | 'toggleSelected'

export interface FocusedRow {
  /** Whether the key was pressed on the row itself, rather than on a button inside it. */
  onRow: boolean
  hasChildren: boolean
  expanded: boolean
}

export const rowKeyAction = (key: string, row: FocusedRow): RowKeyAction | null => {
  if (key === ' ') {
    return row.onRow ? 'toggleEnabled' : null
  }
  if (key === 'Enter') {
    if (!row.onRow) {
      return null
    }
    return row.hasChildren ? 'toggleOpen' : 'toggleSelected'
  }
  if (!row.hasChildren) {
    return null
  }
  if ((key === 'ArrowRight' && !row.expanded) || (key === 'ArrowLeft' && row.expanded)) {
    return 'toggleOpen'
  }
  return null
}

/**
 * The top-level groups that start folded: all but Machining Time, which opens on its folders — the
 * Estimate stops there, so open it is a handful of rows, and the ones most often typed over.
 */
const FOLDED_GROUPS = new Set(['group:materials', 'group:setup-charges', 'group:other'])

/**
 * Whether a row with lines under it starts closed: a machining folder — a setup, or a 3+1 / 3+2 hold
 * of setups, under Machining Time — does, and so does each top-level group but Machining Time. A row a person has opened or closed is theirs from then on (`isCollapsed`).
 */
export const startsCollapsed = (
  line: { type: string; parentSourceKey?: string | null; sourceKey?: string },
  hasChildren: boolean,
): boolean =>
  hasChildren &&
  ((line.type === 'setup' && Boolean(line.parentSourceKey)) ||
    FOLDED_GROUPS.has(line.sourceKey ?? ''))

/** Whether a row is closed now: as it starts, unless the person has turned it the other way. */
export const isCollapsed = (startsClosed: boolean, turned: boolean): boolean =>
  startsClosed !== turned
