import { describe, expect, it } from 'vitest'
import { clickedFeature, featureActions, featuresAt } from './feature-actions'

const line = (sourceKey: string, name: string, tags: Array<string> | null, parent?: string) => ({
  type: tags ? ('action' as const) : ('setup' as const),
  sourceKey,
  name,
  parentSourceKey: parent ?? null,
  metadata: tags ? { featureTags: tags } : {},
})

const LINES = [
  line('setup:1', 'Setup 1', null),
  line('setup:2', 'Setup 2', null),
  // The table lists Setup 2's action first; the plan cuts Setup 1 first.
  line('a:2:1', 'Finish', ['Pocket1'], 'setup:2'),
  line('a:1:1', 'Rough', ['Pocket1', 'Hole1'], 'setup:1'),
  line('a:1:2', 'Drill', ['Hole1'], 'setup:1'),
  line('a:1:3', 'Chamfer', ['pocket1'], 'setup:1'),
]
const ORDER = [
  { sourceKey: 'a:1:1' },
  { sourceKey: 'a:1:2' },
  { sourceKey: 'a:1:3' },
  { sourceKey: 'a:2:1' },
]

describe('featureActions', () => {
  it('lists the rows that cut each feature, in plan order, named under their setup', () => {
    const actions = featureActions(LINES, ORDER)
    expect(actions.get('pocket1')).toEqual([
      { sourceKey: 'a:1:1', name: 'Setup 1 · Rough' },
      { sourceKey: 'a:1:3', name: 'Setup 1 · Chamfer' },
      { sourceKey: 'a:2:1', name: 'Setup 2 · Finish' },
    ])
    expect(actions.get('hole1')?.map((each) => each.sourceKey)).toEqual(['a:1:1', 'a:1:2'])
  })

  it('keeps a row the plan’s order does not reach, after the rest', () => {
    const actions = featureActions(LINES, ORDER.slice(1))
    expect(actions.get('pocket1')?.map((each) => each.sourceKey)).toEqual([
      'a:1:3',
      'a:2:1',
      'a:1:1',
    ])
  })
})

describe('clickedFeature', () => {
  it('reads the most likely feature under the click that an action cuts', () => {
    const actions = featureActions(LINES, ORDER)
    expect(clickedFeature(['Face9', 'Hole1', 'Pocket1'], actions)).toBe('Hole1')
    expect(clickedFeature(['Face9'], actions)).toBeNull()
  })
})

describe('featuresAt', () => {
  const custom = { tag: 'Trim1', regions: [4, 5], from: 'Wall1' }
  it('reads a face as the plan’s trimmed feature holding it, right after the one it was trimmed from', () => {
    expect(featuresAt({ ranked: ['Profile1', 'wall1', 'Face1'], region: 4 }, [custom])).toEqual([
      'Profile1',
      'wall1',
      'Trim1',
      'Face1',
    ])
  })
  it('puts one trimmed from a feature not under the face, or from none, after them all', () => {
    const loose = { tag: 'Trim2', regions: [4], from: null }
    const away = { tag: 'Trim3', regions: [4], from: 'Gone1' }
    expect(featuresAt({ ranked: ['Profile1'], region: 4 }, [loose, away])).toEqual([
      'Profile1',
      'Trim2',
      'Trim3',
    ])
  })
  it('leaves a face no trimmed feature holds as the report ranks it', () => {
    expect(featuresAt({ ranked: ['Profile1', 'Wall1'], region: 9 }, [custom])).toEqual([
      'Profile1',
      'Wall1',
    ])
  })
  it('lets a click reach the custom feature an action cuts where no report feature is cut', () => {
    const actions = featureActions([line('a', 'Finish wall', ['Trim1'])], [{ sourceKey: 'a' }])
    expect(clickedFeature(['Profile1', 'Wall1'], actions)).toBeNull()
    expect(
      clickedFeature(featuresAt({ ranked: ['Profile1', 'Wall1'], region: 5 }, [custom]), actions),
    ).toBe('Trim1')
  })
})
