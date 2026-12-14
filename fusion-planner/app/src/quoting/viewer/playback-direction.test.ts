import { expect, it } from 'vitest'
import type { PlanSetup } from '../estimate/adapter'
import { actionDirection } from './playback'

it('uses the action’s calculated setup axis rather than the selected/pricing-table setup', () => {
  const setups = [
    { direction: { x: 0, y: 0, z: 1 }, actions: [{ actionId: 'a' }] },
    { direction: { x: 1, y: 0, z: 0 }, actions: [{ actionId: 'b' }] },
  ] as Array<PlanSetup>
  expect(actionDirection(setups, 'b')).toEqual({ x: 1, y: 0, z: 0 })
  expect(actionDirection(setups, 'a')).toEqual({ x: 0, y: 0, z: 1 })
  expect(actionDirection(setups, 'unknown')).toBeNull()
})
