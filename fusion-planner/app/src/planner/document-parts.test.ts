import { describe, expect, it } from 'vitest'

import type { DocumentSetup, SetupBody } from '../backend/types'
import { groupOfCopy, leftOutBut, partGroups, sentGroup, ticked } from './document-parts'

const body = (token: string, name: string, component = token): SetupBody => ({
  token,
  name,
  component,
})
const ONE = body('body1@1', 'Body1', 'body1')
const TWO = body('body1@2', 'Body1', 'body1')
const JAW = body('jaw', 'SoftJaw')

const setup = (id: number, name: string, part: SetupBody | null, reason: string | null = null) =>
  ({
    id: String(id),
    name,
    direction: [0, 0, 1],
    bodies: part ? [part] : [],
    part,
    reason,
  }) satisfies DocumentSetup

// barrel_machiningV2: Op1 and Op2 on two copies of Body1, Soft Jaws on the jaw between them.
const ALL = [
  setup(1, 'Op1', ONE),
  setup(2, 'Soft Jaws', JAW),
  setup(3, 'Op2', TWO),
  setup(4, 'Old', ONE, 'Suppressed in Fusion'),
  setup(5, 'Empty', null, 'Machines no body: give it a model in Fusion'),
]

describe('the setups by part', () => {
  it('groups copies of one body as one part, in browser order; the unusable apart', () => {
    const { groups, unusable } = partGroups(ALL)
    expect(groups.map((group) => [group.part.name, group.setups.map((s) => s.name)])).toEqual([
      ['Body1', ['Op1', 'Op2']],
      ['SoftJaw', ['Soft Jaws']],
    ])
    expect(unusable.map((s) => s.name)).toEqual(['Old', 'Empty'])
  })

  it('sends one part at a time: the first, before anything is unticked', () => {
    const { groups } = partGroups(ALL)
    const [body1, jaw] = groups
    expect(sentGroup(groups, [])).toBe(body1)
    expect(leftOutBut(groups, [], body1!)).toEqual(['2'])
    // Body1 all unticked: the jaw is sent.
    expect(sentGroup(groups, ['1', '3'])).toBe(jaw)
    expect(leftOutBut(groups, ['1', '3'], jaw!)).toEqual(['1', '3'])
    expect(sentGroup(groups, ['1', '2', '3'])).toBeNull()
  })

  it('ticking another part’s setup sends that part instead', () => {
    const { groups } = partGroups(ALL)
    const [body1, jaw] = groups
    expect(ticked(groups, ['2'], jaw!, ['2'], true)).toEqual(['1', '3'])
    expect(ticked(groups, ['2'], body1!, ['3'], false)).toEqual(['2', '3'])
  })

  it('finds the open part by the copy it was planned on', () => {
    const { groups } = partGroups(ALL)
    expect(groupOfCopy(groups, 'body1@2')?.part.name).toBe('Body1')
    expect(groupOfCopy(groups, 'elsewhere')).toBeNull()
  })
})
