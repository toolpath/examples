import type { FeatureState, Refusal } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'
import {
  PART_BODY_LOST,
  REGION_PLAN_REFUSALS,
  STOCK_BODY_MISFIT,
  STOCK_BODY_REFUSALS,
  STOCK_BODY_UNUSABLE,
} from '@toolpath/quoting/inputs'

import {
  checkText,
  COVERAGE_LABELS,
  draftInvalidText,
  planRefusalClauses,
  refusalClauseText,
  refusalText,
  regionLabel,
  regionsWords,
  stateText,
  type ShownCheck,
} from './plan-words'

/*
  The Plan page's words for the kinds `@toolpath/plan` gives. Each sentence here is the one the
  package wrote before it gave kinds, so the screen reads as it did.
*/

describe('refusalText', () => {
  const top = { id: 's1', name: 'Top' }
  const wall = { id: 'g1', name: 'Wall' }
  /** Every refusal, by kind: a kind the package adds fails to compile here until it is worded. */
  const said: { [K in Refusal['kind']]: [Extract<Refusal, { kind: K }>, string] } = {
    groupGone: [{ kind: 'groupGone' }, 'That folder is gone.'],
    tooDeep: [{ kind: 'tooDeep', max: 6 }, 'Folders sit at most 6 below their setup.'],
    tooManySetups: [{ kind: 'tooManySetups', max: 6 }, 'A plan holds at most 6 setups.'],
    idTaken: [{ kind: 'idTaken' }, 'That id is taken: each folder needs an id of its own.'],
    notAnAction: [{ kind: 'notAnAction' }, 'That is not a plan action.'],
    noTool: [{ kind: 'noTool' }, 'No tool can cut that feature, so a pin machines nothing.'],
    needsSaved: [{ kind: 'needsSaved' }, 'This needs the plan as applied.'],
    notEmpty: [{ kind: 'notEmpty' }, 'Start from Toolpath’s plan while the plan holds no folders.'],
    notWholeMove: [{ kind: 'notWholeMove' }, 'A folder moves a whole number of places.'],
    directionTaken: [
      { kind: 'directionTaken', group: wall },
      'Wall is cut from that direction already.',
    ],
    directionIsSetup: [
      { kind: 'directionIsSetup', setup: top },
      'It is cut from Top’s direction, a setup already.',
    ],
    noGroupFacing: [
      { kind: 'noGroupFacing', group: top },
      'No folder in Top is cut from that direction.',
    ],
    otherWay: [{ kind: 'otherWay' }, 'Rows stay in folders cut from their own direction.'],
    intoItself: [{ kind: 'intoItself' }, 'A folder can’t go inside itself.'],
    hasOrientations: [{ kind: 'hasOrientations' }, 'Move or delete its tool orientations first.'],
    orientationOutsideSetup: [
      { kind: 'orientationOutsideSetup' },
      'Only a folder inside a setup can be a tool orientation.',
    ],
    orientationNeedsAxes: [
      { kind: 'orientationNeedsAxes' },
      'Only a 3+1 or 3+2 setup has tool orientations.',
    ],
    holdOnlySetup: [{ kind: 'holdOnlySetup' }, 'Only a setup has a hold.'],
    notByRegion: [
      { kind: 'notByRegion' },
      'Analyzed before regions could make features: analyze it again.',
    ],
    staleFeature: [{ kind: 'staleFeature' }, 'Made on an older analysis: re-create it.'],
  }

  it.each(Object.values(said))('words %o', (refusal, text) => {
    expect(refusalText(refusal)).toBe(text)
  })
})

describe('refusalClauseText', () => {
  it.each([
    [
      { kind: 'staleRegions' } as const,
      'Toolpath was updated since this part was analyzed. Try again to analyze it again.',
    ],
    [
      { kind: 'unknownRegions' } as const,
      'Some ignored faces are not on this part’s current analysis. Clear them, then ignore them again.',
    ],
    [
      { kind: 'notOffered', text: 'Top: feature Pocket' } as const,
      'Top: feature Pocket could not be measured, so Toolpath cannot plan it — unpin it, or pin its faces as another feature',
    ],
    [
      { kind: 'clause', text: 'Top: the direction was already listed' } as const,
      'Top: the direction was already listed',
    ],
  ])('words %o', (clause, said) => {
    expect(refusalClauseText(clause)).toBe(said)
  })
})

describe('draftInvalidText', () => {
  it.each([
    [{ kind: 'noSetups' } as const, 'The plan has no list of setups.'],
    [{ kind: 'tooManySetups', max: 64 } as const, 'A plan can state at most 64 setups.'],
    [{ kind: 'setupDirection' } as const, 'A setup needs a direction.'],
    [{ kind: 'setupProcess' } as const, 'A setup is held 3 axis, 3+1 or 3+2.'],
    [{ kind: 'groupId' } as const, 'A folder needs an id of its own and a name.'],
    [{ kind: 'tooDeep', max: 6 } as const, 'A folder can sit at most 6 below its setup.'],
    [{ kind: 'groupDirection' } as const, 'A folder’s direction is three numbers.'],
    [{ kind: 'notFeatureTags' } as const, 'A folder’s features are feature tags.'],
    [
      { kind: 'notCustomFeatures' } as const,
      'A folder’s own features are lists of the part’s regions.',
    ],
    [{ kind: 'assignedTwice' } as const, 'A feature can be pinned in one folder only.'],
    [{ kind: 'directionTwice' } as const, 'Each direction can be a setup only once.'],
  ])('words %o', (why, said) => {
    expect(draftInvalidText(why)).toBe(said)
  })
})

describe('checkText', () => {
  const wall = { id: 'g1', name: 'Wall' }
  const show = { kind: 'notMachined' } as const
  /**
   * Every check that found something, by kind, each way it is worded: a kind the package adds fails
   * to compile here until it is worded. One that passed is not said.
   */
  const said: {
    [K in ShownCheck['kind']]: Array<[Extract<ShownCheck, { kind: K }>, string]>
  } = {
    unknownFeature: [
      [
        { kind: 'unknownFeature', severity: 'blocking', group: wall, tag: '2a' },
        'A feature pinned in Wall is not one of this part’s. Unpin it.',
      ],
    ],
    notAnalyzed: [
      [
        { kind: 'notAnalyzed', severity: 'blocking', group: wall, analysis: 'undetected' },
        'Wall faces a direction Toolpath could not analyze. Open Wall and retry, or delete it.',
      ],
      [
        { kind: 'notAnalyzed', severity: 'warning', group: wall, analysis: 'analyzing' },
        'Wall’s direction is still being analyzed. Its features arrive when it is done.',
      ],
      [
        { kind: 'notAnalyzed', severity: 'blocking', group: wall, analysis: 'unanalyzed' },
        'Wall’s direction is not analyzed. Open Wall and analyze it.',
      ],
    ],
    otherWay: [
      [
        {
          kind: 'otherWay',
          severity: 'blocking',
          group: wall,
          feature: { tag: '2a', label: 'Pocket 2' },
        },
        'Pocket 2 is cut from another direction than Wall. Move it to a folder facing its way, or unpin it.',
      ],
    ],
    kernelMoved: [
      [
        { kind: 'kernelMoved', severity: 'warning' },
        'Features pinned before Toolpath’s last update may be refused: pin them again.',
      ],
    ],
    changed: [[{ kind: 'changed', severity: 'info' }, 'Constraints changed since these results.']],
    notMachined: [
      [{ kind: 'notMachined', severity: 'warning', count: 1, show }, '1 feature nothing machines.'],
      [
        { kind: 'notMachined', severity: 'warning', count: 3, show },
        '3 features nothing machines.',
      ],
    ],
    notFinished: [
      [
        { kind: 'notFinished', severity: 'warning', count: 1, show },
        '1 feature not finished: Toolpath roughs it, but no pass finishes it.',
      ],
      [
        { kind: 'notFinished', severity: 'warning', count: 2, show },
        '2 features not finished: Toolpath roughs them, but no pass finishes them.',
      ],
    ],
    cannotCut: [
      [
        { kind: 'cannotCut', severity: 'warning', count: 1, show },
        '1 feature can’t be cut as planned.',
      ],
      [
        { kind: 'cannotCut', severity: 'warning', count: 2, show },
        '2 features can’t be cut as planned.',
      ],
    ],
    emptyGroups: [
      [{ kind: 'emptyGroups', severity: 'warning', count: 1, show }, '1 folder has nothing in it.'],
      [
        { kind: 'emptyGroups', severity: 'warning', count: 3, show },
        '3 folders have nothing in them.',
      ],
    ],
  }

  it.each(Object.values(said).flat())('words %o', (check, text) => {
    expect(checkText(check)).toBe(text)
  })
})

describe('stateText', () => {
  const f = (n: number) => ({ id: `f${n}`, name: `Folder ${n}` })
  const pocket = { tag: 'pocket', label: 'POCKET' }
  const text = (state: FeatureState) => stateText(state, 'f1')

  it('says where a feature is in the glossary’s words, from the open folder', () => {
    expect(text({ kind: 'open', groups: [] })).toBe('Toolpath Decides')
    expect(text({ kind: 'done', groups: [] })).toBe('Ignored')
    // Pinned in the open folder: it is not named.
    expect(text({ kind: 'assigned', groups: [f(1)] })).toBe('Pinned')
    expect(text({ kind: 'assigned', groups: [f(2)] })).toBe('Pinned in Folder 2')
  })

  it('says a feature inside another is part of it, and names the first of several folders', () => {
    expect(text({ kind: 'partOf', whole: pocket, groups: [f(3)] })).toBe(
      'Part of POCKET in Folder 3',
    )
    expect(text({ kind: 'partOf', whole: pocket, groups: [f(2), f(3)] })).toBe(
      'Part of POCKET in Folder 2 +1',
    )
    expect(text({ kind: 'partOf', whole: pocket, groups: [f(2), f(3), f(4)] })).toBe(
      'Part of POCKET in Folder 2 +2',
    )
  })
})

describe('planRefusalClauses', () => {
  it('says a stock body’s refusal, and a part outside its stock body, as they are', () => {
    expect(planRefusalClauses(STOCK_BODY_MISFIT)).toEqual([
      { kind: 'clause', text: STOCK_BODY_MISFIT },
    ])
    expect(planRefusalClauses(STOCK_BODY_REFUSALS.unknown_body!)).toEqual([
      { kind: 'clause', text: STOCK_BODY_REFUSALS.unknown_body },
    ])
  })

  it.each(Object.entries(REGION_PLAN_REFUSALS))(
    'says the server’s refusal to state a plan by region (%s) as one clause',
    (_, words) => {
      expect(planRefusalClauses(words)).toEqual([{ kind: 'clause', text: words }])
    },
  )

  it('says a failure no run gets past, in its words, as one clause', () => {
    for (const words of [PART_BODY_LOST, STOCK_BODY_UNUSABLE]) {
      expect(planRefusalClauses(words)).toEqual([{ kind: 'clause', text: words }])
    }
  })

  it('reads any other failure as the plan package does', () => {
    expect(planRefusalClauses('unknown_regions: 4012')).toEqual([{ kind: 'unknownRegions' }])
    expect(planRefusalClauses('geometry: the part could not be read')).toBeNull()
    expect(planRefusalClauses(null)).toBeNull()
  })
})

describe('the coverage labels and notes', () => {
  it('names each coverage kind in the app’s words', () => {
    expect(COVERAGE_LABELS).toEqual({
      assigned: 'Pinned',
      atShape: 'At shape in stock',
      done: 'Ignored',
      open: 'Toolpath Decides',
      machined: 'Machined',
      notMachined: 'Not machined',
    })
  })

  it('names regions in order, one or many', () => {
    expect(regionLabel([7])).toBe('Region 7')
    expect(regionLabel([9, 2])).toBe('Regions 2, 9')
  })
})

describe('regionsWords', () => {
  it('names one region, and runs of consecutive ones joined', () => {
    expect(regionsWords([41])).toBe('region 41')
    expect(regionsWords([47, 41, 42, 43])).toBe('regions 41–43, 47')
    expect(regionsWords([2, 5])).toBe('regions 2, 5')
  })
})
