import { cn } from '@toolpath/ui'
import type { FC } from 'react'
import { moveInList } from '../../planner/list-keys'
import { plural } from './region-session'
import type { GroupChipsView } from './right-column'
import { LABEL, StagingBox } from './staging-box'

export interface GroupChipsProps {
  group: GroupChipsView
  nudging: boolean
  onLight: (regions: Array<number>) => void
}

/**
 * A hole group's edit as staged: its holes as chips, lit on the part from the pointer, a click on
 * one — or on the hole on the part — staging it out or back. In its own box, or in the card of the
 * setup it is edited in.
 */
export const GroupChips: FC<GroupChipsProps> = ({ group, nudging, onLight }) => {
  const out = group.holes.filter((hole) => hole.out).length
  return (
    <StagingBox nudging={nudging} label="Editing">
      {/* As written, not uppercased: a hole's size carries units, "mm" not "MM". */}
      <span className={cn(LABEL, 'normal-case break-words text-gray-700 dark:text-zinc-200')}>
        Editing {group.title}
      </span>
      <span className="text-gray dark:text-zinc-300">
        {out > 0 ? `${plural(out, 'hole')} to take out` : 'No holes taken out yet.'}
      </span>
      {/* A row of chips: ← → as well as ↑ ↓ move between them. */}
      <ul
        aria-label="Holes in this group"
        className="flex max-h-32 flex-wrap gap-1 overflow-y-auto"
        onKeyDown={(e) => moveInList(e, { across: true })}
      >
        {group.holes.map((hole) => (
          <li key={hole.tag}>
            <button
              type="button"
              data-row
              aria-pressed={hole.out}
              onClick={() => group.onToggle(hole.regions)}
              onMouseEnter={() => onLight([...hole.regions])}
              onMouseLeave={() => onLight([])}
              className={cn(
                'rounded border border-info/40 bg-white px-1.5 py-0.5 tabular-nums text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 dark:bg-zinc-900 dark:text-zinc-200',
                hole.out && 'text-gray-400 line-through dark:text-zinc-400',
              )}
            >
              {hole.label}
            </button>
          </li>
        ))}
      </ul>
    </StagingBox>
  )
}
