import type { ReactNode } from 'react'

export interface SectionProps {
  label: string
  children: ReactNode
  note?: ReactNode
}

/**
 * One setting: its name above it, small and quiet, then the control and a note under it. Narrow
 *: the palette is about 400 px wide on Settings, so the Fusion canvas beside it stays free to
 * pick bodies in.
 */
export const Section = ({ label, children, note }: SectionProps) => {
  return (
    <section aria-label={label}>
      <h3 className="mb-1.5 text-2xs font-semibold tracking-wide text-gray-500 uppercase dark:text-zinc-400">
        {label}
      </h3>
      {children}
      {note ? <p className="mt-1.5 text-xs text-gray-500 dark:text-zinc-300">{note}</p> : null}
    </section>
  )
}
