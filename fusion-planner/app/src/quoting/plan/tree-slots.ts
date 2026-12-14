/** Said on what is carried over another part's subtree: it can't be dropped there. */
export const OTHER_PART = 'Folders and pins belong to one part'

/**
 * Whether `at`, a point in the window, is over another part's place in the assembly's tree than
 * the one `own` — an element of a part's subtree — is in. False outside an assembly's tree.
 */
export const overOtherPart = (own: Element | null, at: { x: number; y: number }): boolean => {
  const home = own?.closest('[data-part-id]') ?? null
  const tree = home?.closest('[data-assembly-tree]') ?? null
  if (!home || !tree) {
    return false
  }
  return [...tree.querySelectorAll('[data-part-id]')].some((place) => {
    if (place === home) {
      return false
    }
    const box = place.getBoundingClientRect()
    return at.x >= box.left && at.x <= box.right && at.y >= box.top && at.y <= box.bottom
  })
}
