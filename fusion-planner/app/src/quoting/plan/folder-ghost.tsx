import { FolderIcon } from '@phosphor-icons/react'
import { cn } from '@toolpath/ui'
import type { FC } from 'react'

export interface FolderGhostProps {
  name: string
  holds: number
  refusal: string | null
  cursor: string
}

/** A carried folder, as its row lifted off the tree, under the pointer. */
export const FolderGhost: FC<FolderGhostProps> = ({ name, holds, refusal, cursor }) => (
  <div
    aria-hidden
    className={cn(
      'flex w-64 select-none items-center gap-1.5 rounded border border-gray-100 bg-white px-2 py-1 text-sm font-medium text-gray-600 shadow-lg dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100',
      cursor,
    )}
  >
    <FolderIcon weight="duotone" className="size-4 shrink-0 text-gray dark:text-zinc-300" />
    <span className="min-w-0 truncate">{name}</span>
    {holds > 0 ? (
      <span className="shrink-0 rounded bg-gray-50 px-1 text-xs font-semibold tabular-nums text-gray dark:bg-zinc-700 dark:text-zinc-200">
        +{holds}
      </span>
    ) : null}
    {refusal ? (
      <span className="min-w-0 truncate text-xs font-normal text-danger">{refusal}</span>
    ) : null}
  </div>
)
