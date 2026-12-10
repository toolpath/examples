import { describe, expect, it } from 'vitest'

import {
  applyIntent,
  DEFAULT_INPUTS,
  emptyDraft,
  freshDraft,
  parseStoredDraft,
} from './local-draft'

const UP = { x: 0, y: 0, z: 1 }
const setup = { id: 'f1', name: 'Folder 1', direction: UP, features: ['a'], groups: [] }

describe('parseStoredDraft', () => {
  it('starts a part never planned empty, with no edits', () => {
    const empty = {
      saved: emptyDraft(),
      edits: null,
      setupMode: null,
      stock: null,
      leftOutSetups: [],
      workholding: null,
    }
    expect(parseStoredDraft(null)).toEqual(empty)
    expect(parseStoredDraft({ saved: 'junk' })).toEqual(empty)
  })

  it('reads back the setups unticked in Settings as ids, each once, Fusion’s numbers included', () => {
    expect(
      parseStoredDraft({ leftOutSetups: [12, '13', 12, null, { id: 4 }] }).leftOutSetups,
    ).toEqual(['12', '13'])
    expect(parseStoredDraft({ leftOutSetups: 'Top' }).leftOutSetups).toEqual([])
  })

  it('reads back what applyIntent kept, and the edits held on it', () => {
    const saved = applyIntent(emptyDraft(), { ...emptyDraft(), setups: [setup] }, 'k1', new Date(0))
    const edits = { ...saved, done: [4, 2, 2], doneKernel: 'k1' }
    const back = parseStoredDraft(JSON.parse(JSON.stringify({ saved, edits })))
    expect(back.saved).toEqual(saved)
    expect(back.edits?.done).toEqual([2, 4])
    expect(back.edits?.setups).toEqual([setup])
  })

  it('keeps the default crib where the kept one is empty or unreadable', () => {
    const saved = {
      ...emptyDraft(),
      inputs: { ...DEFAULT_INPUTS, toolCrib: [{ kind: 'nope', id: 1 }] },
    }
    expect(parseStoredDraft({ saved }).saved.inputs.toolCrib).toEqual(DEFAULT_INPUTS.toolCrib)
  })

  it('keeps the crib in the order it was ranked, each library once', () => {
    const toolCrib = [
      { kind: 'explicit', id: 'cloud://Mills' },
      { kind: 'implicit', id: 'toolpath-default' },
      { kind: 'explicit', id: 'local://Drills' },
      { kind: 'explicit', id: 'cloud://Mills' },
    ]
    const saved = { ...emptyDraft(), inputs: { ...DEFAULT_INPUTS, toolCrib } }
    expect(parseStoredDraft({ saved }).saved.inputs.toolCrib).toEqual(toolCrib.slice(0, 3))
  })

  it('reads back where CAM goes, and nothing chosen as null', () => {
    expect(parseStoredDraft({ saved: emptyDraft(), setupMode: 'create' }).setupMode).toBe('create')
    expect(parseStoredDraft({ saved: emptyDraft(), setupMode: 'elsewhere' }).setupMode).toBeNull()
  })

  it('reads back the rule set chosen, None as None, and anything else as None', () => {
    expect(parseStoredDraft({ saved: emptyDraft(), ruleSetId: 'shop' }).ruleSetId).toBe('shop')
    expect(parseStoredDraft({ saved: emptyDraft(), ruleSetId: null }).ruleSetId).toBeNull()
    expect(parseStoredDraft({ saved: emptyDraft(), ruleSetId: 7 }).ruleSetId).toBeNull()
  })

  it('has no rule set at all for a draft kept before rules, so it takes the one carried', () => {
    expect('ruleSetId' in parseStoredDraft({ saved: emptyDraft() })).toBe(false)
  })

  it('reads back the workholding chosen, and one the Engine has no such mode for as none chosen', () => {
    expect(parseStoredDraft({ saved: emptyDraft(), workholding: 'vacuumTable' }).workholding).toBe(
      'vacuumTable',
    )
    expect(parseStoredDraft({ workholding: 'thinAir' }).workholding).toBe('thinAir')
    expect(parseStoredDraft({ saved: emptyDraft(), workholding: 'clamps' }).workholding).toBeNull()
  })

  it('keeps the stock body picked in Settings beside the draft, and drops one kept unreadably', () => {
    const bar = { token: 'tok-bar', name: 'Bar stock' }
    expect(parseStoredDraft({ saved: emptyDraft(), stock: bar }).stock).toEqual(bar)
    expect(parseStoredDraft({ stock: bar }).stock).toEqual(bar)
    expect(parseStoredDraft({ saved: emptyDraft(), stock: { token: 7 } }).stock).toBeNull()
  })

  it('drops a done kernel with no faces done', () => {
    const saved = { ...emptyDraft(), done: [], doneKernel: 'k1' }
    expect(parseStoredDraft({ saved }).saved.doneKernel).toBeNull()
  })
})

describe('applyIntent', () => {
  it('moves the version on and stamps the kernel once something is assigned', () => {
    const applied = applyIntent(
      emptyDraft(),
      { ...emptyDraft(), setups: [setup] },
      'k1',
      new Date(0),
    )
    expect(applied).toMatchObject({
      version: 1,
      kernelVersion: 'k1',
      changed: true,
      editedAt: '1970-01-01T00:00:00.000Z',
    })
  })

  it('leaves the kernel alone with nothing assigned', () => {
    expect(applyIntent(emptyDraft(), emptyDraft(), 'k1').kernelVersion).toBeNull()
  })
})

describe('freshDraft (Next starts fresh)', () => {
  const steel = { ...DEFAULT_INPUTS, materialId: 'LowCarbonSteel' }
  const saved = applyIntent(
    { ...emptyDraft(), version: 1 },
    { ...emptyDraft(), setups: [setup], done: [3], additionalDirections: null, inputs: steel },
    'k1',
  )
  const kept = {
    saved,
    edits: { ...saved, setups: [] },
    setupMode: 'fusion' as const,
    stock: null,
    leftOutSetups: ['7'],
    workholding: 'vacuumTable' as const,
    ruleSetId: 'shop',
  }

  it('drops the folders, pins, done faces and edits kept, and keeps the part’s inputs and what sits beside the draft', () => {
    const fresh = freshDraft(kept)
    expect(fresh.saved).toMatchObject({
      setups: [],
      done: [],
      additionalDirections: null,
      threads: [],
      inputs: steel,
    })
    expect(fresh.edits).toBeNull()
    expect(fresh).toMatchObject({
      setupMode: 'fusion',
      stock: null,
      leftOutSetups: ['7'],
      workholding: 'vacuumTable',
      ruleSetId: 'shop',
    })
  })

  it('takes inputs edited but never applied', () => {
    const aluminum = { ...steel, materialId: 'Aluminum' }
    expect(freshDraft({ ...kept, edits: { ...saved, inputs: aluminum } }).saved.inputs).toEqual(
      aluminum,
    )
  })

  it('is a version on from the kept draft, so a plan of the old draft is never taken for it, and reads back as kept', () => {
    const fresh = freshDraft(kept)
    expect(fresh.saved.version).toBe(saved.version + 1)
    expect(applyIntent(fresh.saved, fresh.saved, null).version).toBe(saved.version + 2)
    expect(parseStoredDraft(JSON.parse(JSON.stringify(fresh)))).toEqual(fresh)
  })
})
