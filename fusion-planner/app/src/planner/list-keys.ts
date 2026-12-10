import type { KeyboardEvent } from 'react'

/*
  Arrow keys in every list. A list marks each row it can move to with
  `data-row` on the row's focusable element (a button, a checkbox, an `li` with a tabIndex); its
  container hands its key presses to `moveInList`. ↑ ↓ move between rows, Home and End to the ends;
  → and ← are the list's own (open a folder, go up one), as is ↑ past the first row (back to the
  search box above, say).
*/

/** What → ← and ↑ past the first row do in a list; each is told the row focused. */
export interface ListMoves {
  onRight?: (row: HTMLElement) => void
  onLeft?: (row: HTMLElement | null) => void
  onTop?: () => void
  /** A row of chips that wraps: → ← move to the next and last as ↓ ↑ do. */
  across?: boolean
}

/** The rows a key can move to, top to bottom: those that can take the focus. */
const rowsOf = (list: HTMLElement): Array<HTMLElement> =>
  Array.from(list.querySelectorAll<HTMLElement>('[data-row]')).filter(
    (row) =>
      !(row as HTMLButtonElement).disabled &&
      row.getAttribute('aria-disabled') !== 'true' &&
      !row.hasAttribute('data-disabled'),
  )

/** Focus a row and bring it into view. */
export const focusRow = (row: HTMLElement | undefined | null): boolean => {
  if (!row) {
    return false
  }
  row.focus()
  row.scrollIntoView?.({ block: 'nearest' })
  return true
}

/** Focus the list's first row; false where it has none. */
export const focusFirstRow = (list: HTMLElement | null): boolean =>
  list ? focusRow(rowsOf(list)[0]) : false

/** Move the focus within the list for an arrow, Home or End key; other keys are left alone. */
export function moveInList(e: KeyboardEvent<HTMLElement>, moves: ListMoves = {}): void {
  if (e.altKey || e.metaKey || e.ctrlKey) {
    return
  }
  const rows = rowsOf(e.currentTarget)
  const focused = document.activeElement
  const at = rows.findIndex((row) => row === focused || (focused !== null && row.contains(focused)))
  const row = at >= 0 ? rows[at] : null
  let next: number | null = null
  const key = !moves.across
    ? e.key
    : e.key === 'ArrowRight'
      ? 'ArrowDown'
      : e.key === 'ArrowLeft'
        ? 'ArrowUp'
        : e.key
  switch (key) {
    case 'ArrowDown':
      next = at < 0 ? 0 : Math.min(at + 1, rows.length - 1)
      break
    case 'ArrowUp':
      if (at <= 0 && moves.onTop) {
        e.preventDefault()
        moves.onTop()
        return
      }
      next = at < 0 ? 0 : Math.max(at - 1, 0)
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = rows.length - 1
      break
    case 'ArrowRight':
      if (row && moves.onRight) {
        e.preventDefault()
        moves.onRight(row)
      }
      return
    case 'ArrowLeft':
      if (moves.onLeft) {
        e.preventDefault()
        moves.onLeft(row)
      }
      return
    default:
      return
  }
  if (rows.length > 0 && next !== null) {
    e.preventDefault()
    focusRow(rows[next])
  }
}
