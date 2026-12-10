import { Toggle } from '@toolpath/ui'
import type { FC } from 'react'
import { useUnits } from './units-context'

/** The reader's in/mm switch — a display preference that turns every reading on the page at once. */
export const UnitsToggle: FC = () => {
  const { units, setUnits } = useUnits()
  return (
    <Toggle value={units} onValueChange={(next) => setUnits(next === 'in' ? 'in' : 'mm')} size="lg">
      <Toggle.Item value="in">in</Toggle.Item>
      <Toggle.Item value="mm">mm</Toggle.Item>
    </Toggle>
  )
}
