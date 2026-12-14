import type { FC } from 'react'
import { Note } from '../common/note'
import type { ConfirmEffects } from './region-session'

export interface EffectNotesProps {
  effects: ConfirmEffects
}

/**
 * What Confirm also does, each a note: one per feature it takes from that On overlap doesn't
 * list; what Toolpath may make of the feature it makes; and the regions that stop being
 * ignored. A feature that splits is marked on what splits it instead (`SplitMark`).
 */
export const EffectNotes: FC<EffectNotesProps> = ({ effects }) => (
  <>
    {effects.taken.map((line, index) => (
      <Note key={`${index}|${line}`} kind="attention">
        {line}
      </Note>
    ))}
    {effects.made ? <Note kind="attention">{effects.made}</Note> : null}
    {effects.unignored ? <Note kind="attention">{effects.unignored}</Note> : null}
  </>
)
