/*
  A folder's Confirm and Create feature close the folder, and so do the Ignore and Leave to
  Toolpath trays' ("ignore and leave to should close too"). Refused, the box stays open with its
  selection, to change and confirm again: a refusal is told by the count of refusals said.
*/

/** Run `confirm`, then `close` unless it was refused (`refusals`, the count said so far, went up). */
export const confirmThenClose = (
  confirm: () => void,
  refusals: () => number,
  close: () => void,
): void => {
  const before = refusals()
  confirm()
  if (refusals() === before) {
    close()
  }
}
