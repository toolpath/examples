import { PencilSimpleIcon, XIcon } from '@phosphor-icons/react'
import { FeatureIcon } from './feature-icons'
import { Button, cn, IconButton, Tooltip } from '@toolpath/ui'
import type { FC } from 'react'
import type { PlanFeatureRow } from '@toolpath/plan'
import { type Carried, useTreeDraggable } from './use-folder-drag'
import { type PickClick, ROW_FOCUS, SplitMark } from './plan-tree'

export interface FeatureRowProps {
  feature: PlanFeatureRow
  /** Its number in the group it is listed under, from 1, in the order listed. */
  number?: number | undefined
  selected: boolean
  /** Picked with others, for Delete. */
  picked: boolean
  onSelect: (click: PickClick) => void
  /** Take it out of its folder, on an editable plan. */
  onTakeOut?: (() => void) | undefined
  /** Edit its regions, on an editable plan. */
  onEdit?: (() => void) | undefined
  /** How it is picked up, to drop it into another folder; absent where it can't be. */
  drag?: { id: string; carried: Carried } | undefined
  /** The other folders holding any of its regions — multi-touch. */
  also?: ReadonlyArray<string> | undefined
  /** Why the plan can't state it, the part's report not having it; null for none. */
  unstated?: string | null | undefined
  /** Why Toolpath refused the plan spec at it; null for none. */
  refused?: string | null | undefined
  /** Its pencil's tooltip, where it edits other than the feature's regions. */
  editTip?: string | undefined
  /** Taken out of its group by hand: from where, for the mark's tooltip; null for none. */
  split?: string | null | undefined
}

/** A folder's row: a feature pinned in it. */
export const FeatureRow: FC<FeatureRowProps> = ({
  feature,
  number,
  selected,
  picked,
  onSelect,
  onTakeOut,
  onEdit,
  drag,
  also = [],
  unstated = null,
  refused = null,
  editTip = 'Edit which regions it covers.',
  split = null,
}) => {
  const { setNodeRef, listeners } = useTreeDraggable(
    drag?.id ?? `row:${feature.tag}`,
    drag?.carried,
  )
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn(
        'group flex select-none flex-wrap items-center gap-1.5 rounded px-1.5 py-1',
        selected ? 'bg-info/10' : 'hover:bg-gray-50 dark:hover:bg-zinc-800/60',
        ROW_FOCUS,
        picked && 'ring-1 ring-info/60',
        refused && 'ring-1 ring-danger',
      )}
    >
      <FeatureIcon type={feature.type} className="size-3.5 text-gray-300 dark:text-zinc-400" />
      {/*
        Its number and its name, centred on one line. The name's tooltip wraps it in the kit's own
        span, which is made to give way so the name still truncates.
      */}
      <span className="flex min-w-0 flex-1 items-center gap-1.5 [&>[data-trigger]]:flex [&>[data-trigger]]:min-w-0 [&>[data-trigger]]:flex-1">
        {number !== undefined ? (
          <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-gray-100 px-1 text-xs font-semibold leading-none tabular-nums text-gray dark:bg-zinc-800 dark:text-zinc-200">
            {number}
          </span>
        ) : null}
        {/* Its whole name, once the pointer rests on it: a long one is cut short in the row. */}
        <Tooltip tip={feature.label} delay={500} disableFocusTrigger>
          <button
            type="button"
            data-tree-row
            onClick={onSelect}
            aria-pressed={selected}
            className="min-w-0 flex-1 truncate rounded text-left text-sm text-gray outline-none dark:text-zinc-200"
          >
            {feature.label}
          </button>
        </Tooltip>
        <SplitMark split={split} />
        {also.length > 0 ? (
          <span className="shrink-0 rounded bg-gray-100 px-1 text-xs font-semibold text-gray-600 dark:bg-zinc-800 dark:text-zinc-200">
            multi-touch
          </span>
        ) : null}
      </span>
      {onEdit ? (
        <Tooltip tip={editTip}>
          <IconButton
            aria-label={`Edit ${feature.label}`}
            variant="muted"
            size="sm"
            onClick={onEdit}
          >
            <PencilSimpleIcon />
          </IconButton>
        </Tooltip>
      ) : null}
      {onTakeOut ? (
        <Tooltip tip="Take it out of here; other frames keep it.">
          <IconButton
            aria-label={`Take ${feature.label} out`}
            variant="muted"
            size="sm"
            onClick={onTakeOut}
          >
            <XIcon />
          </IconButton>
        </Tooltip>
      ) : null}
      {also.length > 0 ? (
        <span className="basis-full pl-5 text-xs text-gray-400 dark:text-zinc-400">
          Also pinned to {also.join(', ')}
        </span>
      ) : null}
      {unstated ? (
        <span className="basis-full pl-5 text-xs font-semibold text-warning-darken dark:text-warning">
          {unstated}
        </span>
      ) : null}
      {refused ? (
        <span className="flex basis-full items-center gap-1.5 pl-5 text-xs font-semibold text-danger">
          <span className="min-w-0 flex-1">{refused}</span>
          {/* Selects the feature, as the row's name does: its regions lit on the part. */}
          <Tooltip tip="Select its regions on the part.">
            <Button variant="secondary" size="sm" onClick={onSelect}>
              Show it
            </Button>
          </Tooltip>
        </span>
      ) : null}
    </li>
  )
}
