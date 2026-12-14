import { CaretLeftIcon } from '@phosphor-icons/react'
import { IconButton } from '@toolpath/ui'
import { type ReactNode, useEffect } from 'react'
import { createPortal } from 'react-dom'

export interface SheetPageProps {
  title: string
  onClose: () => void
  children: ReactNode
}

/**
 * A list of its own opened over Settings (the tool libraries, the rules): a panel on top of the
 * whole palette — its steps' bar and its footer dimmed behind it with the form, and out of reach
 * (`inert`), the palette's ✕ too. Back to Settings by the < at its top left (no
 * second ✕), a click on what is dimmed, or Esc (unless Esc is clearing a field). Drawn at the page's
 * top, so nothing the palette lays out can sit over it: z-40, above the palette's ✕ (z-30), under
 * the kit's menus and tooltips (z-50), which open from inside it.
 */
export const SheetPage = ({ title, onClose, children }: SheetPageProps) => {
  useEffect(() => {
    const app = document.getElementById('root')
    app?.setAttribute('inert', '')
    return () => app?.removeAttribute('inert')
  }, [])
  return createPortal(
    <div
      className="fixed inset-0 z-40"
      onKeyDown={(e) => {
        const typed = e.target instanceof HTMLInputElement && e.target.value !== ''
        if (e.key === 'Escape' && !typed && !e.defaultPrevented) {
          e.preventDefault()
          onClose()
        }
      }}
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-black/20 dark:bg-black/50"
        onClick={onClose}
      />
      <section
        aria-label={title}
        className="absolute inset-x-2 top-3 bottom-3 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-gray-50 shadow-xl dark:border-zinc-700 dark:bg-zinc-975"
      >
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-1.5 dark:border-zinc-800 dark:bg-zinc-900">
          <IconButton variant="muted" size="md" aria-label="Back to Settings" onClick={onClose}>
            <CaretLeftIcon aria-hidden />
          </IconButton>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-800 dark:text-zinc-100">
            {title}
          </h2>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">{children}</div>
      </section>
    </div>,
    document.body,
  )
}
