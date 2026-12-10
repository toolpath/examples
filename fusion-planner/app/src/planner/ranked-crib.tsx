import { ArrowDownIcon, ArrowUpIcon, XIcon } from '@phosphor-icons/react'
import { IconButton } from '@toolpath/ui'
import { useEffect, useRef, useState } from 'react'

import { libraryName } from './engine-defaults'
import { focusRow, moveInList } from './list-keys'
import { type Crib, type CribEntry, cribMoved, cribToggled } from './settings'

export const entryName = (entry: CribEntry) =>
  entry.kind === 'implicit' ? 'Toolpath default tools' : libraryName(entry.id)

/** Where a library is kept, from its URL's scheme: `cloud://…` → `cloud`. */
const entryWhere = (entry: CribEntry) =>
  entry.kind === 'implicit' ? 'Toolpath' : entry.id.split('://')[0]

export interface RankedCribProps {
  crib: Crib
  disabled: boolean
  onCrib: (crib: Crib) => void
}

/**
 * The crib in rank order: dragged, or moved with Alt+↑ ↓ (or the arrows a row shows when pointed
 * at), to another rank; Delete takes a library out. ↑ ↓ move between the rows.
 */
export const RankedCrib = ({ crib, disabled, onCrib }: RankedCribProps) => {
  const [dragging, setDragging] = useState<number | null>(null)
  // The row moved with the keys keeps the focus at its new rank.
  const list = useRef<HTMLOListElement>(null)
  const [follow, setFollow] = useState<string | null>(null)
  useEffect(() => {
    if (follow !== null) {
      focusRow(list.current?.querySelector<HTMLElement>(`[data-crib-id="${CSS.escape(follow)}"]`))
      setFollow(null)
    }
  }, [follow, crib])
  if (crib.length === 0) {
    return (
      <p className="text-xs text-gray-500 dark:text-zinc-300">
        None added: Toolpath plans with its default tools.
      </p>
    )
  }
  const move = (at: number, to: number) => {
    setFollow(crib[at].id)
    onCrib(cribMoved(crib, at, to))
  }
  return (
    <ol
      ref={list}
      aria-label="Tool libraries used, in order"
      className="divide-y divide-gray-100 overflow-hidden rounded-md border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900"
      onKeyDown={(e) => moveInList(e)}
    >
      {crib.map((entry, at) => (
        <li
          key={entry.id}
          data-row
          data-crib-id={entry.id}
          tabIndex={0}
          aria-label={`${at + 1}. ${entryName(entry)}`}
          draggable={!disabled}
          onDragStart={() => setDragging(at)}
          onDragEnd={() => setDragging(null)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragging !== null) {
              onCrib(cribMoved(crib, dragging, at))
            }
            setDragging(null)
          }}
          onKeyDown={(e) => {
            if (disabled || e.target !== e.currentTarget) {
              return
            }
            if (e.altKey && e.key === 'ArrowUp' && at > 0) {
              e.preventDefault()
              move(at, at - 1)
            } else if (e.altKey && e.key === 'ArrowDown' && at < crib.length - 1) {
              e.preventDefault()
              move(at, at + 1)
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
              e.preventDefault()
              onCrib(cribToggled(crib, entry))
            }
          }}
          className={`group flex h-8 items-center gap-2 px-2 text-sm outline-none focus-visible:bg-info-lighten focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:ring-inset dark:focus-visible:bg-info/15 ${dragging === at ? 'opacity-50' : ''}`}
        >
          <span className="cursor-grab text-gray-400 dark:text-zinc-400" aria-hidden>
            ⠿
          </span>
          <span className="w-4 text-right text-xs text-gray-500 dark:text-zinc-300">{at + 1}</span>
          <span
            className="min-w-0 flex-1 truncate"
            title={entry.kind === 'explicit' ? entry.id : undefined}
          >
            {entryName(entry)}
          </span>
          <span className="text-xs text-gray-400 dark:text-zinc-400 group-focus-within:hidden group-hover:hidden">
            {entryWhere(entry)}
          </span>
          <span className="hidden items-center group-focus-within:flex group-hover:flex">
            <IconButton
              variant="muted"
              size="sm"
              tabIndex={-1}
              aria-label={`Rank ${entryName(entry)} higher`}
              disabled={disabled || at === 0}
              onClick={() => onCrib(cribMoved(crib, at, at - 1))}
            >
              <ArrowUpIcon aria-hidden />
            </IconButton>
            <IconButton
              variant="muted"
              size="sm"
              tabIndex={-1}
              aria-label={`Rank ${entryName(entry)} lower`}
              disabled={disabled || at === crib.length - 1}
              onClick={() => onCrib(cribMoved(crib, at, at + 1))}
            >
              <ArrowDownIcon aria-hidden />
            </IconButton>
            <IconButton
              variant="muted"
              size="sm"
              tabIndex={-1}
              aria-label={`Don't use ${entryName(entry)}`}
              disabled={disabled}
              onClick={() => onCrib(cribToggled(crib, entry))}
            >
              <XIcon aria-hidden />
            </IconButton>
          </span>
        </li>
      ))}
    </ol>
  )
}
