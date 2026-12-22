import { describe, expect, it, vi } from 'vitest'
import type { Footer } from '../quoting/plan/region-session'
import { CARD_EDITS_TIP, withCardEdits } from './card-edits'

describe('withCardEdits', () => {
  const off: Footer = { label: 'Create feature', live: false, tip: 'Select regions first' }
  const listed: Footer = { label: 'Add 2 frames', live: true, tip: null }

  it('lights Confirm for a card whose setup was changed, with nothing staged; Discard takes the changes back', () => {
    const dropStaged = vi.fn()
    const discardEdits = vi.fn()
    const box = withCardEdits({ footer: off, onDiscard: dropStaged }, true, false, discardEdits)
    expect(box.footer).toEqual({ label: 'Confirm', live: true, tip: CARD_EDITS_TIP })
    box.onDiscard()
    expect(dropStaged).toHaveBeenCalledOnce()
    expect(discardEdits).toHaveBeenCalledOnce()
  })

  it('leaves the footer and Discard to what is staged: the changes kept either way', () => {
    const discardEdits = vi.fn()
    const staged = { footer: listed, onDiscard: vi.fn() }
    const box = withCardEdits(staged, true, true, discardEdits)
    expect(box).toBe(staged)
    box.onDiscard()
    expect(staged.onDiscard).toHaveBeenCalledOnce()
    expect(discardEdits).not.toHaveBeenCalled()
    // Staged but held (frames waiting for the tilt): still held.
    const held = {
      footer: { ...listed, live: false, tip: 'Waiting for the tilt analysis' },
      onDiscard: vi.fn(),
    }
    expect(withCardEdits(held, true, true, discardEdits)).toBe(held)
  })

  it('leaves a card with no changes as it is', () => {
    const box = { footer: off, onDiscard: vi.fn() }
    expect(withCardEdits(box, false, false, vi.fn())).toBe(box)
  })
})
