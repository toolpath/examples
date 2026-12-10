import { ChamferMillIcon, DrillIcon, EndmillIcon, FacemillIcon, TapIcon } from '@toolpath/icons'
import { TOOL_KINDS } from '@toolpath/tool-support'
import { describe, expect, it } from 'vitest'

import { toolIconOf } from './tool-icon'

describe('a tool’s icon', () => {
  it('is the nearest of the five the icons package draws, by the Engine’s kind', () => {
    expect(toolIconOf('FlatEndmill')).toBe(EndmillIcon)
    expect(toolIconOf('FaceEndmill')).toBe(FacemillIcon)
    expect(toolIconOf('ChamferEndmill')).toBe(ChamferMillIcon)
    expect(toolIconOf('SpotDrill')).toBe(DrillIcon)
    expect(toolIconOf('FormingTap')).toBe(TapIcon)
  })

  it('is an end mill for a kind it doesn’t know, or none', () => {
    expect(toolIconOf('Unheard')).toBe(EndmillIcon)
    expect(toolIconOf(undefined)).toBe(EndmillIcon)
  })

  it('covers every tool kind there is', () => {
    for (const kind of TOOL_KINDS) {
      expect(toolIconOf(kind)).toBeTypeOf('function')
    }
  })
})
