import { MAX_CRIB_LIBRARIES } from '@toolpath/quoting/inputs'
import { describe, expect, it } from 'vitest'

import type { DocumentSetup, FusionSetup } from '../backend/types'
import {
  addFolderBlocked,
  cribMoved,
  cribToggled,
  inputsWithSettings,
  libraryChoices,
  libraryFolderView,
  librariesMatching,
  nextBlocked,
  parseRememberedCrib,
  parseRememberedRuleSet,
  resumesKept,
  ticksOnArrival,
  seededFolderIds,
  settingsForBody,
  settingsForPickedBody,
  settingsWithKept,
  setupKey,
  setupModeOf,
  setupSeedsOf,
  startsWithSeeds,
  tickedSetups,
  workholdingOf,
} from './settings'
import { DEFAULT_INPUTS, emptyDraft } from './local-draft'
import { kernelMaterialOf, libraryName } from './engine-defaults'

const DEFAULTS = { kind: 'implicit' as const, id: 'toolpath-default' }
const MILLS = { kind: 'explicit' as const, id: 'cloud://Shop/Mills' }
const DRILLS = { kind: 'explicit' as const, id: 'local://Drills' }

const setup = (name: string, direction: [number, number, number]): FusionSetup => ({
  id: name,
  name,
  direction,
})

describe('setupModeOf', () => {
  it("goes into the user's setups unless they chose otherwise, and creates where there are none", () => {
    const setups = [setup('Top', [0, 0, 1])]
    expect(setupModeOf(null, setups)).toBe('fusion')
    expect(setupModeOf('create', setups)).toBe('create')
    expect(setupModeOf('fusion', [])).toBe('create')
  })
})

describe('workholdingOf', () => {
  it('creating setups, holds the part as chosen, a vise where nothing is', () => {
    expect(workholdingOf('create', 'vacuumTable')).toBe('vacuumTable')
    expect(workholdingOf('create', 'thinAir')).toBe('thinAir')
    expect(workholdingOf('create', null)).toBe('syntheticVise')
  })

  it("going into the user's setups, plans with no vise of Toolpath's, whatever was chosen for creating", () => {
    expect(workholdingOf('fusion', 'syntheticVise')).toBe('thinAir')
    expect(workholdingOf('fusion', null)).toBe('thinAir')
  })
})

describe('the ranked crib', () => {
  it('adds a library ticked last, and takes one unticked out', () => {
    expect(cribToggled([DEFAULTS], MILLS)).toEqual([DEFAULTS, MILLS])
    expect(cribToggled([DEFAULTS, MILLS], DEFAULTS)).toEqual([MILLS])
  })

  it('adds nothing to a full crib', () => {
    const full = Array.from({ length: MAX_CRIB_LIBRARIES }, (_, i) => ({
      kind: 'explicit' as const,
      id: `l://${i}`,
    }))
    expect(cribToggled(full, MILLS)).toBe(full)
  })

  it('moves an entry to another rank, and ignores a move off either end', () => {
    expect(cribMoved([DEFAULTS, MILLS, DRILLS], 2, 0)).toEqual([DRILLS, DEFAULTS, MILLS])
    expect(cribMoved([DEFAULTS, MILLS], 0, 1)).toEqual([MILLS, DEFAULTS])
    expect(cribMoved([DEFAULTS, MILLS], 1, 2)).toEqual([DEFAULTS, MILLS])
  })
})

describe('setupSeedsOf', () => {
  const UP = { x: 0, y: 0, z: 1 }
  const SIDE = { x: 1, y: 0, z: 0 }
  const analyzedOnly = (direction: typeof UP) => direction.z === 1

  it("starts a folder for each setup facing an analyzed direction, named for it, in the part's own direction", () => {
    const seeds = setupSeedsOf([setup('Op 10', [0, 0.0001, 1])], [UP, SIDE], () => true)
    expect(seeds.folders).toEqual([{ name: 'Op 10', direction: UP }])
    expect(seeds.left).toEqual([])
  })

  it('leaves out a setup facing a direction not analyzed, or none the part has, or one a setup before it faces', () => {
    const seeds = setupSeedsOf(
      [
        setup('Op 10', [0, 0, 1]),
        setup('Op 20', [1, 0, 0]),
        setup('Op 30', [0, 1, 0]),
        setup('Op 40', [0, 0, 1]),
      ],
      [UP, SIDE],
      analyzedOnly,
    )
    expect(seeds.folders.map((folder) => folder.name)).toEqual(['Op 10'])
    expect(seeds.left).toEqual(['Op 20', 'Op 30', 'Op 40'])
  })
})

describe('Fusion names', () => {
  it("reads the Engine's material off a Fusion material's name", () => {
    expect(kernelMaterialOf('Aluminum 6061')).toBe('Aluminum')
    expect(kernelMaterialOf('Stainless Steel 304')).toBe('StainlessSteel')
    expect(kernelMaterialOf('Steel, Alloy')).toBe('LowCarbonSteel')
    expect(kernelMaterialOf('ABS Plastic')).toBeNull()
    expect(kernelMaterialOf(null)).toBeNull()
  })

  it("names a library by its URL's last part", () => {
    expect(libraryName('cloud://Shop/Aluminum/')).toBe('Aluminum')
    expect(libraryName('local://Drills')).toBe('Drills')
  })
})

describe('startsWithSeeds', () => {
  const UP = { x: 0, y: 0, z: 1 }
  const DOWN = { x: 0, y: 0, z: -1 }
  const SIDE = { x: 1, y: 0, z: 0 }

  it('holds where the first folders face the setups’ ways, folders added after them kept', () => {
    expect(startsWithSeeds([{ direction: UP }, { direction: SIDE }], [{ direction: UP }])).toBe(
      true,
    )
  })

  it('fails where a folder faces elsewhere, or there are fewer folders than setups', () => {
    expect(startsWithSeeds([{ direction: DOWN }, { direction: UP }], [{ direction: UP }])).toBe(
      false,
    )
    expect(startsWithSeeds([], [{ direction: UP }])).toBe(false)
  })

  it('keeps the user’s own folders after the setups’ whatever Toolpath may add: the user may always add folders', () => {
    expect(startsWithSeeds([{ direction: UP }, { direction: SIDE }], [{ direction: UP }])).toBe(
      true,
    )
  })
})

describe('seededFolderIds', () => {
  const UP = { x: 0, y: 0, z: 1 }
  const DOWN = { x: 0, y: 0, z: -1 }

  it('finds the folders standing for the user’s setups by name and way, and no other', () => {
    const folders = [
      { id: 'a', name: 'Setup1', direction: UP },
      { id: 'b', name: 'Setup1', direction: DOWN },
      { id: 'c', name: 'Folder 2', direction: UP },
    ]
    expect(seededFolderIds(folders, [{ name: 'Setup1', direction: UP }])).toEqual(['a'])
  })
})

describe('addFolderBlocked', () => {
  const base = { folders: 2, maxFolders: 12 }

  it('always lets the user add a folder: "Toolpath may add folders" holds back only the Engine', () => {
    expect(addFolderBlocked(base)).toBeNull()
  })

  it('stops at the most setups a plan holds', () => {
    expect(addFolderBlocked({ folders: 12, maxFolders: 12 })).toBe('A plan holds at most 12 setups')
  })
})

const BLADE = { token: 'tok-blade', name: 'Blade' }

describe('settingsForBody', () => {
  it('takes the body’s Fusion material where Toolpath plans one like it, else aluminum, and keeps the crib', () => {
    expect(settingsForBody(BLADE, [MILLS], 'Stainless Steel 304')).toEqual({
      body: BLADE,
      stock: null,
      materialId: 'StainlessSteel',
      toolCrib: [MILLS],
      setupMode: null,
      leftOutSetups: [],
      workholding: 'syntheticVise',
      ruleSetId: null,
    })
    expect(settingsForBody(BLADE, [], 'ABS Plastic').materialId).toBe('Aluminum')
  })

  it('carries the rule set from the last part, as it carries the crib', () => {
    expect(settingsForBody(BLADE, [MILLS], null, 'shop').ruleSetId).toBe('shop')
  })
})

describe('settingsForPickedBody', () => {
  it('stays on setups of its own where the document has setups, keeping the body picked', () => {
    const picked = settingsForPickedBody(BLADE, [MILLS], 'shop')
    expect(setupModeOf(picked.setupMode, [setup('Op1', [0, 0, 1])])).toBe('create')
    expect(picked).toEqual({
      ...settingsForBody(BLADE, [MILLS], null, 'shop'),
      setupMode: 'create',
    })
  })
})

describe('the setups ticked going into the user’s own', () => {
  const VISE = { token: 'tok-vise', name: 'Vise' }
  const top = {
    id: 11,
    name: 'Top',
    direction: [0, 0, 1],
    bodies: [BLADE, VISE],
  } as unknown as DocumentSetup
  const side = {
    id: 12,
    name: 'Side',
    direction: [1, 0, 0],
    bodies: [BLADE],
  } as unknown as DocumentSetup

  it('ticks all but those left out, by id as kept, Fusion’s numbers as strings', () => {
    expect(tickedSetups([top, side], ['12']).map((each) => each.name)).toEqual(['Top'])
    expect(setupKey(top)).toBe('11')
  })

  it('analyzes nothing until a setup is ticked', () => {
    expect(nextBlocked(settingsForBody(null, []), { ticked: 0 })).toBe('Tick a setup first')
    // Going into the user's setups the stock is theirs: a stock body picked before doesn't block.
    expect(nextBlocked({ ...settingsForBody(BLADE, []), stock: BLADE }, { ticked: 1 })).toBeNull()
  })
})

describe('nextBlocked', () => {
  it('analyzes nothing until a part body is picked, and never the stock as the part', () => {
    expect(nextBlocked(settingsForBody(null, []))).toBe('Select the part body first')
    expect(nextBlocked({ ...settingsForBody(BLADE, []), stock: BLADE })).toBe(
      'The stock can’t be the part body',
    )
    expect(
      nextBlocked({ ...settingsForBody(BLADE, []), stock: { token: 'tok-bar', name: 'Bar' } }),
    ).toBeNull()
  })
})

describe('inputsWithSettings', () => {
  it('puts Settings’ material and ranked crib onto the part’s inputs, keeping the rest', () => {
    const inputs = { ...DEFAULT_INPUTS, processId: 'p1' }
    expect(
      inputsWithSettings(inputs, { materialId: 'LowCarbonSteel', toolCrib: [MILLS, DEFAULTS] }),
    ).toEqual({
      ...inputs,
      materialId: 'LowCarbonSteel',
      toolCrib: [MILLS, DEFAULTS],
    })
  })

  it('is no edit where the inputs already say so, and an edit where only the crib’s order differs', () => {
    const inputs = { ...DEFAULT_INPUTS, toolCrib: [MILLS, DRILLS] }
    expect(
      inputsWithSettings(inputs, { materialId: 'Aluminum', toolCrib: [MILLS, DRILLS] }),
    ).toBeNull()
    expect(
      inputsWithSettings(inputs, { materialId: 'Aluminum', toolCrib: [DRILLS, MILLS] })?.toolCrib,
    ).toEqual([DRILLS, MILLS])
  })
})

describe('parseRememberedRuleSet', () => {
  it('reads back the rule set last chosen, None as None', () => {
    expect(parseRememberedRuleSet(JSON.stringify('shop'))).toBe('shop')
    expect(parseRememberedRuleSet(JSON.stringify(null))).toBeNull()
  })

  it('starts on None from nothing kept, or anything kept unreadably', () => {
    expect(parseRememberedRuleSet(null)).toBeNull()
    expect(parseRememberedRuleSet('{not json')).toBeNull()
    expect(parseRememberedRuleSet('7')).toBeNull()
  })
})

describe('parseRememberedCrib', () => {
  it('reads back the crib last ranked, in its order', () => {
    expect(parseRememberedCrib(JSON.stringify([MILLS, DEFAULTS]))).toEqual([MILLS, DEFAULTS])
  })

  it('starts afresh from nothing kept, or anything kept unreadably', () => {
    expect(parseRememberedCrib(null)).toBeNull()
    expect(parseRememberedCrib('{not json')).toBeNull()
    expect(parseRememberedCrib(JSON.stringify([MILLS, { kind: 'other', id: 'x' }]))).toBeNull()
    expect(
      parseRememberedCrib(
        JSON.stringify(Array.from({ length: MAX_CRIB_LIBRARIES + 1 }, () => MILLS)),
      ),
    ).toBeNull()
  })
})

describe('libraryChoices', () => {
  it('offers Toolpath’s default tools first, then the libraries by name, once each, ticked where in the crib', () => {
    const found = [
      { url: 'cloud://Shop/Mills', name: 'Mills', path: 'Cloud / Shop' },
      { url: 'cloud://Drills', name: 'Drills', path: 'Cloud' },
      { url: 'cloud://Shop/Mills', name: 'Mills', path: 'Cloud / Shop' },
    ]
    expect(
      libraryChoices(found, [MILLS]).map((choice) => [choice.name, choice.path, choice.taken]),
    ).toEqual([
      ['Toolpath default tools', null, false],
      ['Drills', 'Cloud', false],
      ['Mills', 'Cloud / Shop', true],
    ])
  })
})

describe('browsing the libraries by folder', () => {
  const found = [
    { url: 'cloud://Drills', name: 'Drills', path: 'Cloud' },
    { url: 'cloud://Shop/Mills', name: 'Mills', path: 'Cloud / Shop' },
    { url: 'cloud://Shop/Old/Taps', name: 'Taps', path: 'Cloud / Shop / Old' },
    { url: 'cloud://Shop/Old/Taps 2', name: 'Thread mills', path: 'Cloud / Shop / Old' },
    { url: 'cloud://Archive/Mills', name: 'Mills', path: 'Cloud / Archive' },
  ]
  const choices = libraryChoices(found, [])
  const names = (view: { libraries: Array<{ name: string }> }) =>
    view.libraries.map((choice) => choice.name)

  it('shows the place’s top: its folders with how many libraries each holds, Toolpath’s tools and its own libraries', () => {
    const top = libraryFolderView(choices, [])
    expect(top.folders).toEqual([
      { name: 'Archive', count: 1 },
      { name: 'Shop', count: 3 },
    ])
    expect(names(top)).toEqual(['Toolpath default tools', 'Drills'])
  })

  it('opens a folder: its own folders and libraries, and none from a folder of the same name elsewhere', () => {
    const shop = libraryFolderView(choices, ['Shop'])
    expect(shop.folders).toEqual([{ name: 'Old', count: 2 }])
    expect(shop.libraries.map((choice) => choice.entry.id)).toEqual(['cloud://Shop/Mills'])
    expect(names(libraryFolderView(choices, ['Shop', 'Old']))).toEqual(['Taps', 'Thread mills'])
    expect(libraryFolderView(choices, ['Gone'])).toEqual({ folders: [], libraries: [] })
  })

  it('searches every folder by name, any case', () => {
    expect(librariesMatching(choices, 'mill').map((choice) => [choice.name, choice.path])).toEqual([
      ['Mills', 'Cloud / Archive'],
      ['Mills', 'Cloud / Shop'],
      ['Thread mills', 'Cloud / Shop / Old'],
    ])
    expect(librariesMatching(choices, '  ')).toHaveLength(choices.length)
  })
})

describe('settingsWithKept', () => {
  const fresh = { ...settingsForBody(BLADE, [DEFAULTS], 'Steel'), setupMode: null }

  it('starts a body opened before on what its draft said, not on the Fusion material', () => {
    const saved = {
      ...emptyDraft(),
      version: 14,
      inputs: { ...DEFAULT_INPUTS, materialId: 'Aluminum', toolCrib: [MILLS, DEFAULTS] },
    }
    const bar = { token: 'tok-bar', name: 'Bar' }
    expect(
      settingsWithKept(fresh, {
        saved,
        edits: null,
        setupMode: 'create',
        stock: bar,
        leftOutSetups: ['7'],
      }),
    ).toEqual({
      ...fresh,
      materialId: 'Aluminum',
      toolCrib: [MILLS, DEFAULTS],
      stock: bar,
    })
  })

  it('keeps where CAM goes and the setups ticked as chosen: they come first, and say which body it is', () => {
    const saved = { ...emptyDraft(), version: 3 }
    const chosen = { ...fresh, setupMode: 'fusion' as const, leftOutSetups: ['12'] }
    const out = settingsWithKept(chosen, {
      saved,
      edits: null,
      setupMode: 'create',
      leftOutSetups: [],
    })
    expect([out.setupMode, out.leftOutSetups]).toEqual(['fusion', ['12']])
  })

  it('keeps the workholding the body was planned with, even on a body never planned', () => {
    expect(
      settingsWithKept(fresh, { saved: emptyDraft(), edits: null, workholding: 'vacuumTable' })
        .workholding,
    ).toBe('vacuumTable')
    expect(
      settingsWithKept(fresh, { saved: { ...emptyDraft(), version: 2 }, edits: null }).workholding,
    ).toBe('syntheticVise')
  })

  it('keeps the rule set the body was checked against, None included, even on a body never planned', () => {
    const carried = { ...fresh, ruleSetId: 'standard' }
    expect(
      settingsWithKept(carried, { saved: emptyDraft(), edits: null, ruleSetId: 'shop' }).ruleSetId,
    ).toBe('shop')
    expect(
      settingsWithKept(carried, { saved: emptyDraft(), edits: null, ruleSetId: null }).ruleSetId,
    ).toBeNull()
  })

  it('gives a body kept before rules the rule set carried from the last part', () => {
    const carried = { ...fresh, ruleSetId: 'standard' }
    expect(
      settingsWithKept(carried, { saved: { ...emptyDraft(), version: 2 }, edits: null }).ruleSetId,
    ).toBe('standard')
    expect(settingsWithKept(carried, { saved: emptyDraft(), edits: null })).toBe(carried)
  })

  it('takes the edits held on the draft where it has any', () => {
    const saved = { ...emptyDraft(), version: 2 }
    const edits = {
      ...saved,
      additionalDirections: [],
      inputs: { ...DEFAULT_INPUTS, materialId: 'StainlessSteel' },
    }
    expect(settingsWithKept(fresh, { saved, edits, setupMode: null }).materialId).toBe(
      'StainlessSteel',
    )
  })

  it('keeps the settings of a body opened but never planned or edited', () => {
    expect(settingsWithKept(fresh, { saved: emptyDraft(), edits: null, setupMode: null })).toBe(
      fresh,
    )
  })
})

describe('resumesKept (back to a part where it got to)', () => {
  // Op1 (1) and Op2 (2) machine the part; both were sent, its folders worked on.
  const kept = {
    saved: { ...emptyDraft(), version: 3 },
    edits: null,
    setupMode: 'fusion' as const,
    stock: null,
    leftOutSetups: ['7'],
    workholding: null,
  }
  const sent = {
    setupMode: 'fusion' as const,
    leftOutSetups: ['9'],
    stock: null,
    workholding: 'syntheticVise' as const,
  }

  it('reopens the draft where the part is sent into the same setups of its own', () => {
    // Other parts' setups left out or not: only the part's own count.
    expect(resumesKept(kept, sent, ['1', '2'], true)).toBe(true)
  })

  it('starts fresh where its setups ticked, where CAM goes or the stock changed', () => {
    expect(resumesKept(kept, { ...sent, leftOutSetups: ['2'] }, ['1', '2'], true)).toBe(false)
    expect(resumesKept(kept, { ...sent, setupMode: 'create' }, ['1', '2'], true)).toBe(false)
    expect(
      resumesKept(kept, { ...sent, stock: { token: 's', name: 'Stock' } }, ['1', '2'], true),
    ).toBe(false)
  })

  it('starts fresh for a part never worked on, or kept before where CAM goes was kept', () => {
    expect(resumesKept(null, sent, ['1', '2'], true)).toBe(false)
    expect(resumesKept({ ...kept, saved: emptyDraft() }, sent, ['1', '2'], true)).toBe(false)
    expect(resumesKept({ ...kept, setupMode: null }, sent, ['1', '2'], true)).toBe(false)
  })

  it('starts fresh where the part was analyzed again since: its draft names the old regions', () => {
    expect(resumesKept(kept, sent, ['1', '2'], false)).toBe(false)
  })

  it('creating setups, reopens it held the same way only', () => {
    const creating = { ...kept, setupMode: 'create' as const, workholding: 'vacuumTable' as const }
    const again = { ...sent, setupMode: 'create' as const, workholding: 'vacuumTable' as const }
    expect(resumesKept(creating, again, [], true)).toBe(true)
    expect(resumesKept(creating, { ...again, workholding: 'syntheticVise' }, [], true)).toBe(false)
  })
})

describe('ticksOnArrival (a part opened from another part’s Settings)', () => {
  it('ticks the setups it was last sent with beside the one just clicked', () => {
    // Its setups 1, 2, 3: 3 just clicked (1, 2 left out); last sent with 1 alone. 9 is another part's.
    expect(ticksOnArrival(['1', '2', '9'], ['1', '2', '3'], ['2', '3'])).toEqual(['2', '9'])
  })

  it('changes nothing where every setup of the part was ticked on the way', () => {
    expect(ticksOnArrival(['9'], ['1', '2'], ['2'])).toEqual(['9'])
  })
})
