import { describe, expect, it } from 'vitest'
import {
  chosenColor,
  folderDirectionColor,
  readDirectionColors,
  shownDirectionColors,
  withDirectionColor,
} from './direction-colors'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }
const front = { x: 0, y: -1, z: 0 }
const back = { x: 0, y: 1, z: 0 }
const palette = [1, 2, 3, 4, 5]

describe('direction colours', () => {
  it('sets, replaces and takes back one direction’s colour, the others kept', () => {
    const one = withDirectionColor([], up, 0xff0000)
    const two = withDirectionColor(one, side, 0x00ff00)
    expect(chosenColor(two, up)).toBe(0xff0000)
    expect(chosenColor(withDirectionColor(two, up, 0x0000ff), up)).toBe(0x0000ff)
    expect(withDirectionColor(two, up, null)).toEqual([{ direction: side, color: 0x00ff00 }])
  })

  it('keeps every direction its own colour while none was chosen to match it', () => {
    const chosen = [{ direction: up, color: 9 }]
    expect(shownDirectionColors(chosen, [up, side, front], palette)).toEqual(chosen)
  })

  it('moves a direction whose own colour was chosen for another to one no direction has', () => {
    // `front` was given `back`'s own colour, 4: `back` takes the first nobody has, `front`'s own 3.
    const chosen = [{ direction: front, color: 4 }]
    const shown = shownDirectionColors(chosen, [up, side, front, back], palette)
    expect(chosenColor(shown, front)).toBe(4)
    expect(chosenColor(shown, back)).toBe(3)
    expect(chosenColor(shown, up)).toBeUndefined()
    const drawn = [up, side, front, back].map(
      (direction, index) => chosenColor(shown, direction) ?? palette[index],
    )
    expect(new Set(drawn).size).toBe(4)
  })

  it('leaves a direction its own colour when the palette has none free', () => {
    const chosen = [{ direction: up, color: 2 }]
    expect(shownDirectionColors(chosen, [up, side, front], [1, 2])).toEqual(chosen)
  })

  it('matches a direction bit for bit, as Toolpath serves it', () => {
    expect(chosenColor([{ direction: up, color: 1 }], { x: 0, y: 0, z: 0.9999999 })).toBeUndefined()
  })

  it('drops what is stored that is not a direction and a colour', () => {
    expect(
      readDirectionColors([
        { direction: up, color: 0xff0000 },
        { direction: up, color: 0x1000000 },
        { direction: { x: 'a', y: 0, z: 1 }, color: 1 },
        null,
      ]),
    ).toEqual([{ direction: up, color: 0xff0000 }])
    expect(readDirectionColors(null)).toEqual([])
  })
})

describe('folderDirectionColor', () => {
  const gray = 0x9ca3af

  it('is gray while its direction is analyzed, as its arrow is', () => {
    expect(folderDirectionColor(undefined, 'analyzing', 7, gray)).toBe(gray)
    expect(folderDirectionColor(undefined, 'unanalyzed', 7, gray)).toBe(gray)
  })

  it('keeps a colour chosen for its direction while it is analyzed', () => {
    expect(folderDirectionColor(9, 'analyzing', 7, gray)).toBe(9)
  })

  it('takes its own colour once analyzed, unless one was chosen', () => {
    expect(folderDirectionColor(undefined, 'analyzed', 7, gray)).toBe(7)
    expect(folderDirectionColor(9, 'analyzed', 7, gray)).toBe(9)
  })
})
