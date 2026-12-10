import { describe, expect, it } from 'vitest'
import { FILE_KIND } from '@toolpath/rules'
import { STANDARD_RULE_SET, type DfmRule } from '../quoting/common/dfm-rule-sets'
import {
  addedSet,
  chosenSet,
  copiedSet,
  exportedSet,
  freeName,
  importedSet,
  keptSets,
  rulesChecked,
  standardSet,
  STANDARD_SET_ID,
  type RuleSet,
} from './rule-sets'

const DEEP: DfmRule = {
  id: 'deep',
  target: 'feature',
  subject: 'hole',
  metric: 'ld',
  op: 'gte',
  value: 10,
  color: 'orange',
  enabled: true,
  materialIds: [],
}
const OFF: DfmRule = { ...DEEP, id: 'off', value: 4, enabled: false }
const SHOP: RuleSet = { id: 'shop', name: 'Shop', rules: [DEEP, OFF] }

describe('the sets a user starts with', () => {
  it('are Toolpath’s standard set, where none were kept yet', () => {
    expect(keptSets(null)).toEqual([
      { id: STANDARD_SET_ID, name: 'Standard checks', rules: STANDARD_RULE_SET.rules },
    ])
  })

  it('stay as the user left them, every one deleted included', () => {
    expect(keptSets([])).toEqual([])
    expect(keptSets([SHOP])).toEqual([SHOP])
  })

  it('leave out a set whose rules can’t be read, and a second set of the same id', () => {
    const broken = { id: 'broken', name: 'Broken', rules: [{ metric: 'no such measure' }] }
    expect(keptSets([SHOP, broken, { ...SHOP, name: 'Again' }])).toEqual([SHOP])
  })

  it('are a copy each time: editing one leaves the standard set as it was', () => {
    const one = standardSet()
    ;(one.rules[0] as { value: number }).value = 99
    expect((standardSet().rules[0] as { value: number }).value).toBe(8)
  })
})

describe('making sets', () => {
  it('names a new set by a name not yet taken', () => {
    expect(freeName('New rules', [SHOP])).toBe('New rules')
    expect(freeName('shop', [SHOP])).toBe('shop 2')
    expect(addedSet([{ ...SHOP, name: 'New rules' }])).toMatchObject({
      name: 'New rules 2',
      rules: [],
    })
  })

  it('copies a set under a new id and new rule ids, its rules otherwise the same', () => {
    const copy = copiedSet(SHOP, [SHOP])
    expect(copy.id).not.toBe(SHOP.id)
    expect(copy.name).toBe('Shop copy')
    expect(copy.rules.map((rule) => rule.id)).not.toContain('deep')
    expect(copy.rules.map(({ id: _id, ...rule }) => rule)).toEqual(
      SHOP.rules.map(({ id: _id, ...rule }) => rule),
    )
  })
})

describe('rule-set files', () => {
  it('export a set and import it again as a new set of the same rules', () => {
    const { fileName, text } = exportedSet(SHOP)
    expect(fileName).toBe('Shop.json')
    expect(JSON.parse(text)).toMatchObject({ kind: FILE_KIND, name: 'Shop' })
    const read = importedSet({ name: fileName, text }, [SHOP])
    if ('error' in read) throw new Error(read.error)
    expect(read.set.name).toBe('Shop 2')
    expect(read.set.id).not.toBe('shop')
    // A file carries a rule's own fields: every rule read is on.
    expect(
      read.set.rules.map((rule) => ({
        metric: rule.metric,
        value: (rule as { value: number }).value,
        enabled: rule.enabled,
      })),
    ).toEqual([
      { metric: 'ld', value: 10, enabled: true },
      { metric: 'ld', value: 4, enabled: true },
    ])
  })

  it('name an imported set by the file where the file names none', () => {
    const read = importedSet(
      { name: 'aluminium plate.json', text: JSON.stringify({ rules: [DEEP] }) },
      [],
    )
    expect(read).toMatchObject({ set: { name: 'aluminium plate' }, skipped: 0 })
  })

  it('say why a file isn’t a rule set', () => {
    expect(importedSet({ name: 'x.json', text: 'not json' }, [])).toEqual({
      error: 'This is not JSON.',
    })
    expect(importedSet({ name: 'x.json', text: '{"kind":"tools","rules":[]}' }, [])).toMatchObject({
      error: expect.stringContaining('not a rule set'),
    })
  })

  it('offer a file name the file system takes', () => {
    expect(exportedSet({ ...SHOP, name: 'Steel / 4:1' }).fileName).toBe('Steel 4 1.json')
  })
})

describe('the rules a part is checked against', () => {
  it('are none, where no set is chosen or the one chosen was deleted', () => {
    expect(rulesChecked([SHOP], null)).toEqual([])
    expect(rulesChecked([SHOP], 'gone')).toEqual([])
    expect(chosenSet([SHOP], 'gone')).toBeNull()
  })

  it('are the chosen set’s rules that are on, each known by its set', () => {
    expect(rulesChecked([SHOP], 'shop')).toEqual([{ ...DEEP, setId: 'shop' }])
  })
})
