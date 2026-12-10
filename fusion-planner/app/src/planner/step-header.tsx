import { cn, Tabs } from '@toolpath/ui'
import type { ReactNode } from 'react'

import { StepTab } from './step-tab'

/** The palette's steps, in order. */
export type Step = 'settings' | 'directions' | 'review'

const STEPS: ReadonlyArray<{ step: Step; label: string }> = [
  { step: 'settings', label: 'Settings' },
  { step: 'directions', label: 'Plan' },
  { step: 'review', label: 'Review' },
]

export interface StepHeaderProps {
  step: Step
  onStep: (step: Step) => void
  blocked: (step: Step) => string | null
}

/**
 * The steps across the top: the one shown, and each other that can open; `blocked` says why one
 * can't. The step's own buttons are at the bottom right (`StepFooter`).
 */
export const StepHeader = ({ step, onStep, blocked }: StepHeaderProps) => {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 bg-white py-1 pr-10 pl-3 dark:border-zinc-800 dark:bg-zinc-900">
      <nav aria-label="Steps">
        <Tabs
          size="md"
          value={step}
          // A blocked step stays shut: Toolpath UI's tabs can't be disabled, so the pick is refused here.
          onValueChange={(next) => {
            if (blocked(next as Step) === null && next !== step) {
              onStep(next as Step)
            }
          }}
          className="border-b-0"
        >
          <Tabs.List className="h-8 px-0">
            {STEPS.map((each, at) => (
              <StepTab
                key={each.step}
                value={each.step}
                number={at + 1}
                label={each.label}
                current={step === each.step}
                blocked={blocked(each.step)}
              />
            ))}
          </Tabs.List>
        </Tabs>
      </nav>
    </header>
  )
}

export interface StepActionsProps {
  children: ReactNode
  className?: string
}

/**
 * The step's own buttons (Next, Undo, Confirm plan, Load in Fusion…) at the bottom right of the
 * palette (moved from the step bar), outside the page so nothing on it covers them.
 * `children` before them: the step's words, where the step has a bar of its own for them.
 */
export const StepActions = ({ children, className }: StepActionsProps) => {
  return (
    <div
      role="toolbar"
      aria-label="Step actions"
      className={cn('ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5', className)}
    >
      {children}
    </div>
  )
}

export interface StepFooterProps {
  children: ReactNode
  /** At the bar's left, apart from the step's buttons (Undo, Redo). */
  start?: ReactNode
}

/** A bar of its own at the bottom of a step, for its buttons. */
export const StepFooter = ({ children, start }: StepFooterProps) => {
  return (
    <footer className="flex shrink-0 items-center gap-1.5 border-t border-gray-200 bg-white px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-900">
      {start ? <div className="flex shrink-0 items-center gap-1.5">{start}</div> : null}
      <StepActions>{children}</StepActions>
    </footer>
  )
}
