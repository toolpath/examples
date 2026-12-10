import { describe, expect, it } from 'vitest'
import { featureActions } from './feature-actions'
import { focusPlace, focusTrack, programFocus } from './program-focus'

const line = (sourceKey: string, tags: Array<string>) => ({
  type: 'action' as const,
  sourceKey,
  name: sourceKey,
  parentSourceKey: null,
  metadata: { featureTags: tags },
})
// The table lists d first; the plan cuts a, b, c, d.
const LINES = [
  line('d', ['Pocket1']),
  line('a', ['Pocket1']),
  line('b', []),
  line('c', ['Pocket1']),
]
const ORDER = [{ sourceKey: 'a' }, { sourceKey: 'b' }, { sourceKey: 'c' }, { sourceKey: 'd' }]
const actionsByFeature = featureActions(LINES, ORDER)
const base = {
  tool: null,
  clickedTag: null,
  selected: new Set<string>(),
  actionsByFeature,
  lines: LINES,
  order: ORDER,
  featureName: (tag: string) => (tag === 'Pocket1' ? 'Pocket' : 'Feature'),
}
const keysOf = (ops: ReadonlyArray<{ sourceKey: string }>) => ops.map((op) => op.sourceKey)

describe('programFocus', () => {
  it('is a tool’s operations in machining order, named by its number', () => {
    const tool = { key: 't', number: '@st-05', name: 'Endmill', actions: [LINES[3]!, LINES[1]!] }
    const focus = programFocus({ ...base, tool, selected: new Set(['a', 'c']) })
    expect(focus).toMatchObject({ kind: 'tool', key: 't', name: '@st-05' })
    expect(keysOf(focus!.ops)).toEqual(['a', 'c'])
  })

  it('is a folder’s operations in machining order, named by it; a folder with none is no focus', () => {
    const folder = { key: 'setup:1', name: 'Folder 1', actions: [LINES[3]!, LINES[1]!] }
    const focus = programFocus({ ...base, folder, selected: new Set(['setup:1']) })
    expect(focus).toMatchObject({ kind: 'folder', key: 'setup:1', name: 'Folder 1' })
    expect(keysOf(focus!.ops)).toEqual(['a', 'c'])
    expect(
      programFocus({ ...base, folder: { ...folder, actions: [] }, selected: new Set(['setup:1']) }),
    ).toBeNull()
  })

  it('is the feature clicked, its operations in machining order, while one of them is selected alone', () => {
    const clickedTag = 'Pocket1'
    const focus = programFocus({ ...base, clickedTag, selected: new Set(['c']) })
    expect(focus).toMatchObject({ kind: 'feature', key: 'Pocket1', name: 'Pocket' })
    expect(keysOf(focus!.ops)).toEqual(['a', 'c', 'd'])
  })

  it('is the feature clicked on its whole selection, every operation of it selected, over a tool’s', () => {
    const clickedTag = 'Pocket1'
    // a, c and d happen to be one tool's exactly: the feature clicked is what is in focus.
    const tool = {
      key: 't',
      number: '@st-05',
      name: 'Endmill',
      actions: [LINES[1]!, LINES[3]!, LINES[0]!],
    }
    const focus = programFocus({ ...base, tool, clickedTag, selected: new Set(['a', 'c', 'd']) })
    expect(focus).toMatchObject({ kind: 'feature', key: 'Pocket1' })
  })

  it('is nothing once the selection leaves the feature, empties or holds several', () => {
    const clickedTag = 'Pocket1'
    expect(programFocus({ ...base, clickedTag, selected: new Set(['b']) })).toBeNull()
    expect(programFocus({ ...base, clickedTag, selected: new Set() })).toBeNull()
    expect(programFocus({ ...base, clickedTag, selected: new Set(['a', 'c']) })).toBeNull()
    expect(programFocus({ ...base, selected: new Set(['a']) })).toBeNull()
  })
})

describe('focusTrack and focusPlace', () => {
  const focus = programFocus({
    ...base,
    clickedTag: 'Pocket1',
    selected: new Set(['c']),
  })!

  it('draws every operation bold on the whole selection, with no current one', () => {
    const track = focusTrack(focus, null)
    expect([...track.selected]).toEqual(['a', 'c', 'd'])
    expect(track.related.size).toBe(0)
    expect(focusPlace(focus, null)).toBe(0)
  })

  it('draws the current operation solid and the rest of the focus tinted', () => {
    const track = focusTrack(focus, 'c')
    expect([...track.selected]).toEqual(['c'])
    expect([...track.related]).toEqual(['a', 'd'])
  })

  it('counts the current operation’s place from one', () => {
    expect(focusPlace(focus, 'c')).toBe(2)
    expect(focusPlace(focus, 'b')).toBe(0)
  })
})
