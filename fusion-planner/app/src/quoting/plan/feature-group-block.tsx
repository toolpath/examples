import { XIcon } from '@phosphor-icons/react'
import { FeatureIcon } from './feature-icons'
import { cn, IconButton, Tooltip } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'
import type { FeatureSectionView, PlanFeatureRow } from '@toolpath/plan'
import { CUSTOM_TYPE } from './region-view'
import {
  CaretButton,
  ON_ROW_HOVER,
  ROW_FOCUS,
  type TreeRows,
  groupKey,
  listedRows,
} from './plan-tree'

/** A feature group's rows, under its header: a step in, as a folder's are. */
const GROUP_NESTED =
  'ml-2.5 flex flex-col gap-0.5 border-l border-gray-100 pl-1.5 dark:border-zinc-800'

export interface FeatureGroupBlockProps {
  folderId: string
  group: FeatureSectionView
  tree: TreeRows
  /**
   * A row, its number in the group it is listed under, from 1, and the tags it stands for: its
   * own, or every hole of a group of identical holes, the row the first of them named for all.
   */
  renderRow: (feature: PlanFeatureRow, number: number, tags: ReadonlyArray<string>) => ReactNode
}

/**
 * A header over a folder's features of one type, folding them away. Only a way of listing them:
 * nothing is carried by it or dropped on it, the arrow keys pass it by, and each row under it is
 * still taken out and carried on its own. Its ✕ takes every feature under it out at once. A hole
 * type's identical holes (a bore's section) are one row, named for the group.
 */
export const FeatureGroupBlock: FC<FeatureGroupBlockProps> = ({
  folderId,
  group,
  tree,
  renderRow,
}) => {
  const key = groupKey(folderId, group.key)
  const open = tree.isOpen(key)
  const count = group.tags.length
  // A folder's own features are the app's: the package names Toolpath's types alone.
  const label = group.type === CUSTOM_TYPE ? 'Custom features' : group.label
  const listed = listedRows(group)
  return (
    <li data-feature-group={group.key}>
      <div
        className={cn(
          'group flex select-none items-center gap-1.5 rounded py-0.5 pl-0.5 pr-1.5 hover:bg-gray-50 dark:hover:bg-zinc-800/60',
          ROW_FOCUS,
        )}
      >
        <CaretButton open={open} label={label} onToggle={() => tree.toggle(key)} />
        <FeatureIcon type={group.type} className="size-3.5 text-gray-300 dark:text-zinc-400" />
        <button
          type="button"
          data-tree-row
          data-tree-move-only
          onClick={() => tree.toggle(key)}
          aria-expanded={open}
          aria-label={`${label}, ${count}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-semibold text-gray-300 outline-none dark:text-zinc-400"
        >
          {/* A type's header in capitals, as a section's. */}
          <span className="truncate uppercase tracking-wider">{label}</span>
          <span className="ml-auto shrink-0 font-normal tabular-nums">{count}</span>
        </button>
        {tree.edits ? (
          <Tooltip
            tip={
              count === 1 ? 'Take it out of this folder.' : `Take all ${count} out of this folder.`
            }
          >
            <IconButton
              aria-label={`Take every ${label} out`}
              variant="muted"
              size="sm"
              onClick={() => tree.edits?.onTakeOut(folderId, group.tags)}
              className={ON_ROW_HOVER}
            >
              <XIcon />
            </IconButton>
          </Tooltip>
        ) : null}
      </div>
      {open ? (
        <ul className={GROUP_NESTED}>
          {listed.map(({ feature, tags }, at) => renderRow(feature, at + 1, tags))}
        </ul>
      ) : null}
    </li>
  )
}
