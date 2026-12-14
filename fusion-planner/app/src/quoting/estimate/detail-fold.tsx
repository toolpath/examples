import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useState, type FC, type ReactNode } from 'react'

/**
 * The sections folded shut, by title: kept as a panel moves from one operation or tool to the next.
 * A title is one section wherever it shows, so each panel's titles are its own.
 */
const folded = new Set<string>()

export interface DetailFoldProps {
  title: string
  after?: ReactNode
  children: ReactNode
}

/**
 * A section of View program's right panel that folds, in an operation's details or a
 * tool's: its heading opens and closes it. Open to start; a section folded stays folded for every
 * operation or tool until it is opened again.
 */
export const DetailFold: FC<DetailFoldProps> = ({ title, after, children }) => {
  const [open, setOpen] = useState(() => !folded.has(title))
  const toggle = () => {
    if (open) {
      folded.add(title)
    } else {
      folded.delete(title)
    }
    setOpen(!open)
  }
  return (
    <section aria-label={title}>
      <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-600 dark:text-zinc-200">
        <button
          type="button"
          aria-expanded={open}
          onClick={toggle}
          className="-ml-1 flex items-center gap-1 rounded px-1 uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75"
        >
          {open ? (
            <CaretDownIcon weight="bold" className="size-3" aria-hidden />
          ) : (
            <CaretRightIcon weight="bold" className="size-3" aria-hidden />
          )}
          {title}
          {after}
        </button>
      </h3>
      {open ? children : null}
    </section>
  )
}
