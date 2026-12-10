import { describe, expect, it } from 'vitest'
import { currentOperation, inMachiningOrder, stepFrom } from './program-cursor'

const op = (sourceKey: string) => ({ sourceKey })
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(op) as [
  ReturnType<typeof op>,
  ...Array<ReturnType<typeof op>>,
]

describe('View program’s current operation', () => {
  it('puts lines in the plan’s machining order, not the table’s', () => {
    expect(inMachiningOrder([c!, a, b!], [a, b!, c!, d!])).toEqual([a, b, c])
  })

  it('is the one operation selected', () => {
    expect(currentOperation({ selectedOne: b!, focusOps: [], cursor: null })).toBe(b)
  })

  it('is none in a focus until a step or Play moves to one of its operations', () => {
    expect(currentOperation({ selectedOne: null, focusOps: [b!, d!], cursor: null })).toBeNull()
    expect(currentOperation({ selectedOne: null, focusOps: [b!, d!], cursor: 'd' })).toBe(d)
    // A step left over from another tool is not one of this one's.
    expect(currentOperation({ selectedOne: null, focusOps: [b!, d!], cursor: 'a' })).toBeNull()
  })

  it('is the operation selected over any tool’s', () => {
    expect(currentOperation({ selectedOne: a, focusOps: [b!, d!], cursor: 'd' })).toBe(a)
  })

  it('is none with nothing selected, or a folder', () => {
    expect(currentOperation({ selectedOne: null, focusOps: [], cursor: 'a' })).toBeNull()
  })
})

describe('a step through operations', () => {
  it('moves to the operation before or after, and stops at either end', () => {
    expect(stepFrom([b!, d!], 'b', 1)).toBe(d)
    expect(stepFrom([b!, d!], 'd', -1)).toBe(b)
    expect(stepFrom([b!, d!], 'd', 1)).toBeNull()
    expect(stepFrom([b!, d!], 'b', -1)).toBeNull()
  })

  it('starts at the first with nothing current, and goes nowhere back', () => {
    expect(stepFrom([a, b!], null, 1)).toBe(a)
    expect(stepFrom([a, b!], null, -1)).toBeNull()
  })

  it('passes over an operation it cannot land on, and steps on from one it was put on', () => {
    const lands = (line: { sourceKey: string }) => line.sourceKey !== 'b'
    expect(stepFrom([a, b!, c!], 'a', 1, lands)).toBe(c)
    expect(stepFrom([a, b!, c!], 'c', -1, lands)).toBe(a)
    expect(stepFrom([a, b!, c!], 'b', 1, lands)).toBe(c)
    expect(stepFrom([b!, c!], null, 1, lands)).toBe(c)
    expect(stepFrom([a, b!], 'a', 1, lands)).toBeNull()
  })

  it('stays within a picked tool’s operations: the program’s others are not stepped to', () => {
    expect(stepFrom([b!, d!], 'b', 1)?.sourceKey).toBe('d')
  })
})
