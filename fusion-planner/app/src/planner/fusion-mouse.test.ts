import { describe, expect, it } from 'vitest'

import { buttonsFor, fusionCtrl, onMac, swipeFor } from './fusion-mouse'

const keys = (
  held: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
) => ({
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...held,
})

describe('the mouse as Fusion moves the view', () => {
  it('on a Mac, SolidWorks pans with Cmd or Option and the middle button, as Fusion does — not with Ctrl', () => {
    expect(buttonsFor('solidworks', keys({ metaKey: true }), true)?.middle).toBe('truck')
    expect(buttonsFor('solidworks', keys({ altKey: true }), true)?.middle).toBe('truck')
    expect(buttonsFor('solidworks', keys({ ctrlKey: true }), true)?.middle).toBe('rotate')
    expect(buttonsFor('solidworks', keys(), true)?.middle).toBe('rotate')
    expect(buttonsFor('solidworks', keys({ shiftKey: true }), true)?.middle).toBe('zoom')
  })

  it('on Windows, Fusion’s Ctrl is Ctrl', () => {
    expect(buttonsFor('solidworks', keys({ ctrlKey: true }), false)?.middle).toBe('truck')
    expect(buttonsFor('solidworks', keys({ metaKey: true }), false)?.middle).toBe('rotate')
    expect(fusionCtrl(keys({ altKey: true }), false)).toBe(false)
  })

  it('Fusion’s own scheme pans with the middle button and orbits with Shift', () => {
    expect(buttonsFor('fusion', keys(), true)?.middle).toBe('truck')
    expect(buttonsFor('fusion', keys({ shiftKey: true }), true)?.middle).toBe('rotate')
  })

  it('leaves schemes no key changes to the viewer', () => {
    expect(buttonsFor('alias', keys(), true)).toBeNull()
  })

  it('knows a Mac by its platform, as Fusion’s palette names itself only "Neutron"', () => {
    expect(onMac({ platform: 'MacIntel', userAgent: 'Neutron/2707.1.23' })).toBe(true)
    expect(onMac({ platform: 'Win32', userAgent: 'Neutron/2707.1.23' })).toBe(false)
  })

  it('knows a Mac by its user agent where no platform is given', () => {
    expect(onMac({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })).toBe(true)
    expect(onMac({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe(false)
  })
})

describe('a trackpad’s two-finger swipe', () => {
  it('under SolidWorks on a Mac: Shift orbits, Cmd or Option pans, a plain swipe and a pinch stay zooms', () => {
    expect(swipeFor('solidworks', keys({ shiftKey: true }), true)).toBe('orbit')
    expect(swipeFor('solidworks', keys({ metaKey: true }), true)).toBe('pan')
    expect(swipeFor('solidworks', keys({ altKey: true }), true)).toBe('pan')
    expect(swipeFor('solidworks', keys(), true)).toBeNull()
    expect(swipeFor('solidworks', keys({ ctrlKey: true }), true)).toBeNull()
  })

  it('on Windows pans with Alt, as Ctrl comes with a pinch there too', () => {
    expect(swipeFor('solidworks', keys({ altKey: true }), false)).toBe('pan')
    expect(swipeFor('solidworks', keys({ ctrlKey: true }), false)).toBeNull()
  })

  it('is left to the viewer under Fusion’s and Inventor’s schemes, whose wheel orbits and pans already', () => {
    expect(swipeFor('fusion', keys({ shiftKey: true }), true)).toBeNull()
    expect(swipeFor('inventor', keys({ metaKey: true }), true)).toBeNull()
  })
})
