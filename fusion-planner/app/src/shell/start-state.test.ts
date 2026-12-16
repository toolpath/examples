import { describe, expect, it } from 'vitest'

import { openingWords, preselectedBody, settingsTabBlocked } from './start-state'
import { emptyDraft } from '../planner/local-draft'
import type { BackendState, JobEvent } from '../backend/types'

const job = (extra: Partial<JobEvent>): JobEvent => ({
  job: 'j',
  kind: 'prepare',
  key: 'k',
  state: 'running',
  message: 'Analyzing',
  progress: 0.42,
  result: null,
  error: null,
  ...extra,
})

describe('openingWords', () => {
  it('says how far opening the part has got', () => {
    expect(openingWords(job({}))).toBe('Analyzing… 42%')
  })

  it('says why opening failed, and nothing once done or for another kind of job', () => {
    expect(openingWords(job({ state: 'failed', error: 'No key' }))).toBe('No key')
    expect(openingWords(job({ state: 'done' }))).toBeNull()
    expect(openingWords(job({ kind: 'plan' }))).toBeNull()
  })
})

const state = (bodies: number, selectedBody: string | null = null): BackendState =>
  ({
    settings: {
      engineUrl: 'https://api.toolpath.com',
      hasKey: true,
      account: null,
      canSignIn: true,
    },
    bodies: {
      document: 'Bladev2',
      bodies: Array.from({ length: bodies }, (_, i) => ({
        token: `t${i}`,
        name: `Body${i}`,
        path: '',
        visible: true,
      })),
    },
    selectedBody,
    jobs: [],
  }) as unknown as BackendState

describe('preselectedBody', () => {
  it('starts Settings on a design’s only body', () => {
    expect(preselectedBody(state(1))).toEqual({ token: 't0', name: 'Body0' })
  })

  it('starts on the body selected in Fusion where there are several', () => {
    expect(preselectedBody(state(3, 't2'))).toEqual({ token: 't2', name: 'Body2' })
  })

  it('starts on none where several bodies and none selected, or none at all', () => {
    expect(preselectedBody(state(2))).toBeNull()
    expect(preselectedBody(state(2, 'gone'))).toBeNull()
    expect(preselectedBody(state(0))).toBeNull()
  })
})

describe('the Plan and Review tabs on Settings', () => {
  const kept = { saved: { ...emptyDraft(), version: 4 }, edits: null, setupMode: 'fusion' as const }
  const part = {
    whyNotNext: null,
    analyzing: false,
    reached: { analyzed: true, planVersion: 4 },
    resume: true,
    kept,
    settingsChanged: false,
  }

  it('open a part analyzed on Plan, and on Review where its last plan is of its kept draft', () => {
    expect(settingsTabBlocked('directions', part)).toBeNull()
    expect(settingsTabBlocked('review', part)).toBeNull()
  })

  it('keep Review shut where there is no plan of the draft, or it is sent differently', () => {
    expect(
      settingsTabBlocked('review', { ...part, reached: { analyzed: true, planVersion: 3 } }),
    ).toMatch(/No plan of the part as it stands/)
    expect(settingsTabBlocked('review', { ...part, kept: { ...kept, edits: kept.saved } })).toMatch(
      /No plan/,
    )
    expect(settingsTabBlocked('review', { ...part, resume: false })).toMatch(/Sent differently/)
    // Plan would put the new material or libraries on as an edit: its plan is no longer the draft's.
    expect(settingsTabBlocked('review', { ...part, settingsChanged: true })).toMatch(
      /Material or tool libraries changed/,
    )
    expect(settingsTabBlocked('directions', { ...part, settingsChanged: true })).toBeNull()
    // Sent differently, Plan still opens: fresh.
    expect(settingsTabBlocked('directions', { ...part, resume: false })).toBeNull()
  })

  it('keep both shut before the part is analyzed, while it is, and while Next can’t go', () => {
    const never = { ...part, reached: { analyzed: false, planVersion: null } }
    expect(settingsTabBlocked('directions', never)).toBe('Click Next to analyze the part first')
    expect(settingsTabBlocked('directions', { ...part, reached: null })).toBe(
      'Click Next to analyze the part first',
    )
    expect(settingsTabBlocked('review', { ...part, analyzing: true })).toMatch(/being analyzed/)
    expect(settingsTabBlocked('directions', { ...part, whyNotNext: 'Tick a setup first' })).toBe(
      'Tick a setup first',
    )
    expect(settingsTabBlocked('settings', never)).toBeNull()
  })
})
