import { Popover } from '@base-ui/react/popover'
import { cn } from '@toolpath/ui'
import { DIRECTION_COLORS } from '@toolpath/viewer'
import { useState, type FC, type ReactNode } from 'react'
import { cssColor } from './plan-tree'

export interface FolderColorPickerProps {
  folderName: string
  color: number | null
  used: ReadonlySet<number>
  onPick: (color: number) => void
  children: ReactNode
}

/**
 * A folder's icon, pressed: the direction colours to draw it in — its direction's colour, on the
 * part and every folder facing it. The one it is drawn in reads pressed; one another direction is
 * drawn in carries a dot, and can still be chosen.
 */
export const FolderColorPicker: FC<FolderColorPickerProps> = ({
  folderName,
  color,
  used,
  onPick,
  children,
}) => {
  const [open, setOpen] = useState(false)
  const pick = (next: number) => {
    onPick(next)
    setOpen(false)
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        nativeButton
        render={
          <button
            type="button"
            aria-label={`Colour of ${folderName}`}
            className="flex shrink-0 items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75"
          />
        }
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="z-50 outline-none"
          side="bottom"
          align="start"
          sideOffset={4}
        >
          <Popover.Popup
            aria-label={`Colour of ${folderName}`}
            className="rounded-md border border-gray-200 bg-white p-2 shadow-lg outline-none dark:border-zinc-800 dark:bg-zinc-900"
          >
            {/* In the order directions take them, six a row. */}
            <div className="grid grid-cols-6 gap-1.5">
              {DIRECTION_COLORS.map((each) => {
                const taken = each !== color && used.has(each)
                return (
                  <button
                    key={each}
                    type="button"
                    aria-label={`Colour ${cssColor(each)}${taken ? ', used by another setup or frame' : ''}`}
                    aria-pressed={each === color}
                    onClick={() => pick(each)}
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full border border-black/10 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:ring-offset-1 dark:border-white/10 dark:ring-offset-zinc-900',
                      each === color &&
                        'ring-2 ring-gray-600 ring-offset-1 ring-offset-white dark:ring-white dark:ring-offset-zinc-900',
                    )}
                    style={{ backgroundColor: cssColor(each) }}
                  >
                    {taken ? <span className="size-1.5 rounded-full bg-white/90" /> : null}
                  </button>
                )
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
