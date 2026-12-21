import { CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react'
import { Button, HelpPopover, Toggle, Tooltip } from '@toolpath/ui'
import { useState, type FC } from 'react'
import { FolderDot } from './folder-details'
import { isOverlap, plural, type Overlap } from './region-session'
import type { ColoredOverlap } from './right-column'

const KEEP_BOTH_TIP = 'Other setups keep these regions too, so both cut them.'
const TAKE_OVER_TIP = "Other setups' features give up these regions."

export interface OnOverlapProps {
  setting: Overlap
  onChange: (next: Overlap) => void
  lines: ReadonlyArray<ColoredOverlap>
  color: string | undefined
}

/**
 * On overlap: one small line under the list, one setting for the page. Its overlaps,
 * line by line, open beneath it, always from › to: the feature in another folder, in its colour,
 * and what is added here, in this folder's (`color`).
 */
export const OnOverlap: FC<OnOverlapProps> = ({ setting, onChange, lines, color }) => {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-1 text-xs">
      <div className="flex items-center gap-2">
        <span className="text-gray-500 dark:text-zinc-400">On overlap</span>
        <HelpPopover label="About On overlap" size="sm">
          Where a region is already in another setup’s feature, Take over moves it here and Keep
          both leaves it there too, so both setups cut it.
        </HelpPopover>
        <Toggle
          aria-label="On overlap"
          size="lg"
          value={setting}
          onValueChange={(next) => {
            if (isOverlap(next)) {
              onChange(next)
            }
          }}
        >
          {/* The tip inside each item: the kit's toggle counts only its own items as children. */}
          <Toggle.Item value="takeOver">
            <Tooltip tip={TAKE_OVER_TIP}>
              <span>Take over</span>
            </Tooltip>
          </Toggle.Item>
          <Toggle.Item value="keepBoth">
            <Tooltip tip={KEEP_BOTH_TIP}>
              <span>Keep both</span>
            </Tooltip>
          </Toggle.Item>
        </Toggle>
        {lines.length > 0 ? (
          <Button
            variant="muted"
            size="sm"
            className="ml-auto"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span className="flex items-center gap-0.5">
              {open ? <CaretDownIcon aria-hidden /> : <CaretRightIcon aria-hidden />}
              {plural(lines.length, 'overlap')}
            </span>
          </Button>
        ) : null}
      </div>
      {open && lines.length > 0 ? (
        <ul aria-label="Overlaps" className="flex flex-col gap-0.5">
          {lines.map((line) => (
            <li
              key={line.key}
              className="flex min-w-0 items-center gap-1.5 text-gray-600 dark:text-zinc-300"
            >
              <FolderDot color={line.color} />
              <span className="min-w-0 truncate">
                {line.feature}{' '}
                <span className="text-gray-400 dark:text-zinc-400">({line.folder})</span>
              </span>
              <span aria-hidden className="shrink-0 text-gray-400 dark:text-zinc-400">
                ›
              </span>
              <span className="sr-only"> to </span>
              <FolderDot color={color} />
              <span className="min-w-0 truncate">{line.added}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
