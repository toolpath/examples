import { Tooltip } from '@toolpath/ui'
import type { FC } from 'react'

/** One term/definition row. Rendered only for a value that is present. */
export interface Detail {
  label: string
  value: string
  /** A catalog's text of any length, which truncates beside its label, its whole text in a tooltip. */
  long?: boolean
}

export interface DetailListProps {
  details: Array<Detail>
}

export const DetailList: FC<DetailListProps> = ({ details }) =>
  details.length === 0 ? null : (
    <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-sm">
      {details.map(({ label, value, long }) =>
        long ? (
          <div key={label} className="col-span-2 flex min-w-0 gap-3">
            <dt className="shrink-0 text-xs leading-6 text-gray-300 dark:text-zinc-400">{label}</dt>
            <dd className="min-w-0 flex-1 truncate text-right leading-6 font-medium text-gray-600 dark:text-zinc-100">
              <Tooltip tip={value}>
                <span>{value}</span>
              </Tooltip>
            </dd>
          </div>
        ) : (
          <div key={label} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-xs leading-6 text-gray-300 dark:text-zinc-400">{label}</dt>
            <dd className="text-right leading-6 font-medium text-gray-600 tabular-nums dark:text-zinc-100">
              {value}
            </dd>
          </div>
        ),
      )}
    </dl>
  )
