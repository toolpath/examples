import { BooksIcon, CheckIcon, PlusIcon } from '@phosphor-icons/react'

import { cn } from '@toolpath/ui'

import type { LibraryChoice } from './settings'

export interface LibraryRowProps {
  choice: LibraryChoice
  /** Its folder, said where libraries of every folder are listed together (a search). */
  where?: string | null
  full: boolean
  disabled: boolean
  onAdd: (choice: LibraryChoice) => void
}

/** A library offered: added to the crib on a click, unless it is in it already or the crib is full. */
export const LibraryRow = ({ choice, where, full, disabled, onAdd }: LibraryRowProps) => {
  return (
    <li>
      <button
        type="button"
        data-row
        aria-label={choice.taken ? `${choice.name} is added` : `Add ${choice.name}`}
        className="group flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm outline-none hover:bg-white focus-visible:bg-info-lighten focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:ring-inset disabled:cursor-default disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:focus-visible:bg-info/15 dark:disabled:hover:bg-transparent"
        disabled={disabled || choice.taken || full}
        onClick={() => onAdd(choice)}
      >
        <BooksIcon className="size-4 shrink-0 text-gray-400 dark:text-zinc-400" aria-hidden />
        <span className="min-w-0 truncate">{choice.name}</span>
        {/* Its folder, in a search across folders. */}
        {where !== undefined ? (
          <span className="ml-auto shrink-0 text-2xs text-gray-400 dark:text-zinc-400">
            {where ?? 'Toolpath'}
          </span>
        ) : null}
        {choice.taken ? (
          <CheckIcon
            weight="bold"
            className={cn('size-4 shrink-0 text-success', where === undefined && 'ml-auto')}
            aria-hidden
          />
        ) : (
          // Drawn as a button: the whole row is the one that adds it.
          <span
            aria-hidden
            className={cn(
              'flex shrink-0 items-center gap-1 rounded border border-gray-200 bg-white px-1.5 py-0.5 text-xs font-medium text-gray-600 shadow-xs group-hover:border-gray-300 group-disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:group-hover:border-zinc-600',
              where === undefined && 'ml-auto',
            )}
          >
            <PlusIcon weight="bold" className="size-3" />
            Add
          </span>
        )}
      </button>
    </li>
  )
}
