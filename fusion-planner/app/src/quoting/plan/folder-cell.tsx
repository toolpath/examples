import { CaretUpDownIcon } from '@phosphor-icons/react'
import { Combobox, Tooltip } from '@toolpath/ui'
import type { FC } from 'react'
import type { FolderChoice, HolesBoxActions, HolesRowView } from './holes-box'
import { WIDE_LIST } from './threads'

interface Props {
  color: string | null
}

/** A folder's dot, in its colour; Toolpath's, empty. */
const FolderDot: FC<Props> = ({ color }) =>
  color ? (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  ) : (
    <span
      aria-hidden
      className="size-2 shrink-0 rounded-full border border-gray-400 dark:border-zinc-500"
    />
  )

export interface FolderCellProps {
  row: HolesRowView
  onFolder: HolesBoxActions['onFolder']
}

/** The folder cell: a dropdown where the group can move from here, else its number and colour. */
export const FolderCell: FC<FolderCellProps> = ({ row, onFolder }) => {
  const shown = row.folder ? (
    <span className="flex items-center gap-1 tabular-nums">
      <FolderDot color={row.folder.color} />
      {row.folder.number}
    </span>
  ) : (
    <span className="text-gray-400 dark:text-zinc-400">—</span>
  )
  if (!row.folders) {
    return (
      <Tooltip tip={row.folder?.name ?? 'Toolpath decides'}>
        <span>
          {shown}
          <span className="sr-only">{row.folder?.name ?? 'Toolpath decides'}</span>
        </span>
      </Tooltip>
    )
  }
  const choice = row.folders.find((each) => each.id === (row.folder?.id ?? null))
  return (
    <Combobox<FolderChoice>
      items={row.folders}
      value={choice ?? null}
      onValueChange={(next) => {
        if (next) {
          onFolder(row.key, next.id)
        }
      }}
      itemToStringLabel={(each) => each?.name ?? ''}
      itemToStringValue={(each) => each?.id ?? 'toolpath'}
      isItemEqualToValue={(a, b) => a?.id === b?.id}
      size="md"
      variant="secondary"
    >
      <Tooltip tip={row.folder?.name ?? 'Toolpath decides'}>
        <Combobox.Trigger
          nativeButton
          aria-label={`Folder of ${row.name}: ${row.folder?.name ?? 'Toolpath decides'}`}
          className="flex items-center gap-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 disabled:cursor-not-allowed"
        >
          {shown}
          <CaretUpDownIcon className="size-3 text-gray-300 dark:text-zinc-400" aria-hidden />
        </Combobox.Trigger>
      </Tooltip>
      {/* Wider than its cell: each folder's whole name. */}
      <Combobox.Popover className={WIDE_LIST}>
        <Combobox.List>
          {(each: FolderChoice) => (
            <Combobox.Item key={each.id ?? 'toolpath'} value={each}>
              <span className="flex items-center gap-2">
                <FolderDot color={each.color} />
                {each.name}
              </span>
            </Combobox.Item>
          )}
        </Combobox.List>
      </Combobox.Popover>
    </Combobox>
  )
}
