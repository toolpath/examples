import { describe, expect, it } from 'vitest'
import type { Footer } from '../quoting/plan/region-session'
import { CARD_EDITS_TIP, withCardEdits } from './card-edits'

describe('withCardEdits', () => {
  const off: Footer = { label: 'Create feature', live: false, tip: 'Select regions first' }
  const listed: Footer = { label: 'Add 2 frames', live: true, tip: null }

  it('lights Confirm for a card whose setup was changed, with nothing staged', () => {
    expect(withCardEdits(off, true, false)).toEqual({
      label: 'Confirm',
      live: true,
      tip: CARD_EDITS_TIP,
    })
  })

  it('leaves the footer to what is staged: Confirm adds it, the changes kept', () => {
    expect(withCardEdits(listed, true, true)).toBe(listed)
    // Staged but held (frames waiting for the tilt): still held.
    const held = { ...listed, live: false, tip: 'Waiting for the tilt analysis' }
    expect(withCardEdits(held, true, true)).toBe(held)
  })

  it('leaves a card with no changes as it is', () => {
    expect(withCardEdits(off, false, false)).toBe(off)
  })
})
