import { Popover } from '@base-ui/react/popover'
import { FunnelIcon } from '@phosphor-icons/react'
import { Checkbox, cn } from '@toolpath/ui'
import type { FC } from 'react'

export interface LibraryFilterProps {
  /** Each library, with how many of the plan's tools come from it, in the plan's order. */
  libraries: ReadonlyArray<{ name: string; count: number }>
  /** The libraries shown; null for all. */
  shown: ReadonlySet<string> | null
  onChange: (shown: ReadonlySet<string> | null) => void
}

/**
 * The Library column's filter: a funnel beside its heading, and a list of the libraries the
 * plan's tools come from, each ticked to show its tools. None ticked shows them all; the funnel is
 * filled while any is ticked, even every one, so a tick always shows where it was put.
 */
export const LibraryFilter: FC<LibraryFilterProps> = ({ libraries, shown, onChange }) => {
  const filtering = shown !== null
  const toggle = (name: string, on: boolean) => {
    const next = new Set(shown ?? [])
    if (on) {
      next.add(name)
    } else {
      next.delete(name)
    }
    onChange(next.size === 0 ? null : next)
  }
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={filtering ? `Filter libraries: ${[...shown].join(', ')}` : 'Filter libraries'}
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 dark:hover:text-zinc-100',
          filtering ? 'text-info' : 'text-gray-300 dark:text-zinc-400',
        )}
      >
        <FunnelIcon weight={filtering ? 'fill' : 'regular'} className="size-3" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="z-50 outline-none"
          side="bottom"
          align="start"
          sideOffset={4}
        >
          <Popover.Popup
            className="w-56 rounded-lg border border-gray-100 bg-white p-2 text-xs shadow-lg outline-none dark:border-zinc-800 dark:bg-zinc-900"
            // Keys here are the list's, not the Tools tab's (its arrows), but Escape, which closes it.
            onKeyDown={(event) => {
              if (event.key !== 'Escape') {
                event.stopPropagation()
              }
            }}
          >
            <Popover.Title className="px-1 pb-1 font-semibold text-gray-600 dark:text-zinc-50">
              Libraries
            </Popover.Title>
            {libraries.map((library) => {
              const on = shown?.has(library.name) ?? false
              return (
                // The whole row toggles, its name as well as its box.
                <div
                  key={library.name}
                  onClick={() => toggle(library.name, !on)}
                  className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-gray-50 dark:hover:bg-zinc-800"
                >
                  <span className="flex" onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      name={`library-${library.name}`}
                      aria-label={`${library.name}, ${library.count}`}
                      size="sm"
                      className="p-0.5"
                      checked={on}
                      onChange={(checked) => toggle(library.name, checked)}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-zinc-100">
                    {library.name}
                  </span>
                  <span className="tabular-nums text-gray-300 dark:text-zinc-400">
                    {library.count}
                  </span>
                </div>
              )
            })}
            {filtering ? (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="mt-1 w-full rounded px-1 py-1 text-left font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75"
              >
                Show all
              </button>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
