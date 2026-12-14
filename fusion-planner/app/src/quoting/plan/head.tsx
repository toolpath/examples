import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react'
import { cn } from '@toolpath/ui'
import type { FC, ReactNode } from 'react'
import type { HolesSort } from './hole-groups'

const HEAD =
  'flex items-center gap-0.5 whitespace-nowrap rounded text-left text-xs font-semibold text-gray-400 dark:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75'
/** A header cell: inset as the body's cells, so each value sits under its head. */
export const TH = 'px-1 pb-1.5 text-left align-bottom font-normal'

export interface HeadProps {
  by: HolesSort['by']
  sort: HolesSort
  onSort: (sort: HolesSort) => void
  label: string
  className?: string
  children: ReactNode
}

/**
 * A column's head: sorts by it, again the other way. `label` names it, holding the words it shows
 * (WCAG label in name); the cell says which way it is sorted (`aria-sort`).
 */
export const Head: FC<HeadProps> = ({ by, sort, onSort, label, className, children }) => {
  const sorted = sort.by === by
  const Caret = !sorted ? null : sort.descending ? CaretDownIcon : CaretUpIcon
  return (
    <th
      className={cn(TH, className)}
      aria-sort={!sorted ? 'none' : sort.descending ? 'descending' : 'ascending'}
    >
      <button
        type="button"
        aria-label={label}
        onClick={() => onSort({ by, descending: sorted && !sort.descending })}
        className={HEAD}
      >
        {children}
        {Caret ? <Caret className="size-3" aria-hidden /> : null}
      </button>
    </th>
  )
}
