import { CaretLeftIcon, type Icon } from '@phosphor-icons/react'
import { Button } from '@toolpath/ui'
import type { FC } from 'react'
import { CloseButton } from './close-button'

export interface CardHeaderProps {
  name: string
  icon: Icon
  subtitle?: string | undefined
  color: string | undefined
  closeLabel: string
  onClose: () => void
  /** A frame's: back to its setup's card, named. */
  back?: { label: string; onBack: () => void } | undefined
}

/**
 * A card's header: its level's icon, in its colour where it has one, its name, what it is ("Setup · 2
 * frames"), and its ✕.
 */
export const CardHeader: FC<CardHeaderProps> = ({
  name,
  icon: LevelIcon,
  subtitle,
  color,
  closeLabel,
  onClose,
  back,
}) => (
  <header className="flex flex-col gap-2 p-3">
    {back ? (
      <Button variant="muted" size="sm" className="self-start" onClick={back.onBack}>
        <span className="flex items-center gap-1 whitespace-nowrap">
          <CaretLeftIcon aria-hidden weight="bold" />
          {back.label}
        </span>
      </Button>
    ) : null}
    <div className="flex items-start gap-2">
      <LevelIcon
        className="mt-0.5 size-5 shrink-0 text-gray-400 dark:text-zinc-400"
        style={color ? { color } : undefined}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-bold text-gray-600 dark:text-zinc-50">{name}</h2>
        {subtitle ? (
          <p className="truncate text-sm text-gray-400 dark:text-zinc-400">{subtitle}</p>
        ) : null}
      </div>
      <CloseButton label={closeLabel} onClick={onClose} />
    </div>
  </header>
)
