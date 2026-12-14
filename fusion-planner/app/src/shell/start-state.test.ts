import { describe, expect, it } from 'vitest'

import { openingWords, preselectedBody } from './start-state'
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
