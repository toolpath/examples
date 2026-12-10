import type { FlatGroup } from '@toolpath/plan'

/*
  The tree's folders as one list, the way dnd-kit's tree example flattens a tree: every folder
  shown, in tree order, each at its depth. A carried folder lands in the gap between two rows that
  the pointer is in, and how far it is dragged sideways is how deep it goes. Where it can land is
  the plan's to say (`projectGroup`); the rows and the pixels are the page's.
*/

/** A folder as the tree holds it: enough to list it. */
interface FolderLike {
  id: string
  parentId: string | null
  depth: number
  groups: ReadonlyArray<FolderLike>
}

const heightOf = (folder: FolderLike): number =>
  folder.groups.length === 0 ? 0 : 1 + Math.max(...folder.groups.map(heightOf))

/**
 * The folders shown, in tree order: a folder's own inside it only while it is open. The carried
 * folder's are left out — they travel with it — so the list is what it can be dropped among.
 */
export const flattenFolders = (
  setups: ReadonlyArray<FolderLike>,
  isOpen: (id: string) => boolean,
  carriedId: string | null = null,
): Array<FlatGroup> => {
  const walk = (folder: FolderLike): Array<FlatGroup> => [
    { id: folder.id, parentId: folder.parentId, depth: folder.depth, height: heightOf(folder) },
    ...(folder.id !== carriedId && isOpen(folder.id) ? folder.groups.flatMap(walk) : []),
  ]
  return setups.flatMap(walk)
}

/** The gap a point is in: how many of the folders' rows, without the carried one, it is below. */
export const gapAt = (
  centres: ReadonlyArray<{ id: string; centreY: number }>,
  carriedId: string,
  y: number,
): number => centres.filter((row) => row.id !== carriedId && row.centreY < y).length

/**
 * The depth a carried folder is dragged to: its own, plus a level for every `indent` dragged right
 * (less for left).
 */
export const depthDraggedTo = (
  items: ReadonlyArray<FlatGroup>,
  carriedId: string,
  offsetX: number,
  indent: number,
): number => {
  const ownDepth = items.find((item) => item.id === carriedId)?.depth ?? 0
  return ownDepth + Math.round(offsetX / indent)
}
