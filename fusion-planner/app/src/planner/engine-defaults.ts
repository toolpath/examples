import { DEFAULT_TILT_DEG } from '@toolpath/quoting/inputs'

import { WORKHOLDING_CHOICES } from '../quoting/profiles/workholding'

export { isWorkholding, type Workholding } from '@toolpath/plan'
export { DEFAULT_WORKHOLDING, WORKHOLDING_LABELS } from '../quoting/profiles/workholding'

// What a plan request carries besides the plan itself, until the part's own settings say otherwise
// (material, machine, crib and stock pickers).

/** The materials the Engine plans for, by its own names (Engine API 1.51's enum). */
export const KERNEL_MATERIALS = ['Aluminum', 'LowCarbonSteel', 'StainlessSteel'] as const
export type KernelMaterial = (typeof KERNEL_MATERIALS)[number]

export const DEFAULT_MATERIAL: KernelMaterial = 'Aluminum'

export const MATERIAL_LABELS: Record<KernelMaterial, string> = {
  Aluminum: 'Aluminum',
  LowCarbonSteel: 'Low-carbon steel',
  StainlessSteel: 'Stainless steel',
}

/**
 * The Engine's material for a Fusion material, by its name ("Aluminum 6061", "Steel, Alloy",
 * "Stainless Steel 304"); null for one it plans no material like (plastics, titanium, brass).
 */
export const kernelMaterialOf = (fusionName: string | null): KernelMaterial | null => {
  const name = (fusionName ?? '').toLowerCase()
  if (name.includes('stainless')) {
    return 'StainlessSteel'
  }
  if (name.includes('alumin')) {
    return 'Aluminum'
  }
  return name.includes('steel') ? 'LowCarbonSteel' : null
}

/** The crib entry id that stands for Toolpath's own default tools (an implicit library). */
export const TOOLPATH_DEFAULT_TOOLS = 'toolpath-default'

/** A Fusion tool library's name, from its URL: its last part (`cloud://Shop/Aluminum` → `Aluminum`). */
export const libraryName = (url: string): string => {
  const at = url.indexOf('://')
  const tail = (at < 0 ? url : url.slice(at + 3)).replace(/\/+$/, '')
  return tail.split('/').at(-1) || url
}

/** Toolpath's default tools, as an implicit library the Engine synthesizes. */
export const DEFAULT_IMPLICIT_LIBRARY = {
  kind: 'implicit',
  name: 'Default tools',
  faceMill: { enabled: true, inch: { enabled: true } },
  flatEndmill: { enabled: true, inch: { enabled: true, minDiameter: 0.794, maxDiameter: 12.7 } },
  bullNose: { enabled: true, inch: { enabled: true, minDiameter: 0.794, maxDiameter: 12.7 } },
  ballEndmill: { enabled: true, inch: { enabled: true, minDiameter: 0.794, maxDiameter: 12.7 } },
  drill: {
    enabled: true,
    inch: { enabled: true, minDiameter: 0.343 },
    metric: { enabled: true, minDiameter: 1 },
  },
  chamfer: { enabled: true, inch: { enabled: true, minDiameter: 0.794 } },
  keyseat: { enabled: true, inch: { enabled: true, minDiameter: 0.794 } },
  tap: { enabled: true, inch: { enabled: true }, metric: { enabled: true } },
  cornerRounding: { enabled: false },
} as const

/** A machine as a plan request carries it. */
export interface MachineSent {
  name: string
  maxRpm: number
  toolChangeSeconds: number
}

export const DEFAULT_MACHINE: MachineSent = {
  name: 'Default machine',
  maxRpm: 10000,
  toolChangeSeconds: 0,
}

export const DEFAULT_STOCK = { mode: 'automaticFlatBar' } as const

/**
 * How the part is held as Toolpath plans it (the Engine's `workholding`, `@toolpath/plan`'s): a vise
 * it makes for each setup, a vacuum table, or nothing (`thinAir`: no fixture, so nothing keeps a cut
 * off where one is). The Engine takes no fixture body of the user's. Named as quoting names them
 * (`profiles/workholding.tsx`), in the order Settings offers them.
 */
export const WORKHOLDINGS = WORKHOLDING_CHOICES.map((choice) => choice.id)

/** The tilt of the add-in's one machine: what a 3+2 setup reaches, as quoting's machines tilt by default. */
export const MAX_TILT_DEG = DEFAULT_TILT_DEG

/**
 * The add-in's one machine (`DEFAULT_MACHINE`) as a setup names it (`DraftSetup.machineProfileId`):
 * every setup is on it. Not `''`, which plan reads as no machine chosen, one that tilts none.
 */
export const MACHINE_ID = 'default'
