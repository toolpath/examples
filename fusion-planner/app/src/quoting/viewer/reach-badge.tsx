import { cn } from '@toolpath/ui'
import type { FC } from 'react'
import { cssColor } from '../plan/plan-tree'
import type { MarkerLook } from './tilt-reach'

/**
 * A marker's badge at the end of its line: a frame's number in a circle, machine Z's "Z" in a
 * square, both on one pill ("1 · Z"); filled in its colour, or outlined (`MarkerLook`).
 */
interface Props {
  label: string | null
  z: boolean
  color: number
  look: MarkerLook
}

export const ReachBadge: FC<Props> = ({ label, z, color: own, look }) => {
  const color = cssColor(own)
  const shape = label === null ? 'square' : z ? 'pill' : 'round'
  return (
    <span
      aria-hidden
      data-frame-marker={label === null ? undefined : look}
      data-machine-z={z ? look : undefined}
      className={cn(
        'flex select-none items-center justify-center whitespace-nowrap text-xs font-bold shadow',
        shape === 'square' ? 'rounded' : 'rounded-full',
        shape === 'pill'
          ? cn('px-2', look === 'open' ? 'h-7' : 'h-6')
          : look === 'open'
            ? 'size-7'
            : 'size-6',
        look === 'outlined' ? 'border-2 bg-white dark:bg-zinc-900' : 'text-white',
      )}
      style={look === 'outlined' ? { borderColor: color, color } : { backgroundColor: color }}
    >
      {label === null ? 'Z' : z ? `${label} · Z` : label}
    </span>
  )
}
