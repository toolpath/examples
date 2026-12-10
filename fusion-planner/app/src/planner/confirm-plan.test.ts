import { describe, expect, it } from 'vitest'

import { afterConfirm, loadBlocked } from './confirm-plan'

describe('afterConfirm', () => {
  it('opens Review once the plan read is of the draft and nothing runs', () => {
    expect(
      afterConfirm({
        planIsOfSaved: true,
        toolpathsKept: true,
        calculating: false,
        busy: false,
        failed: false,
      }),
    ).toBe('review')
  })
  it('opens Review on the plan as soon as it is made, its toolpaths still being calculated', () => {
    expect(
      afterConfirm({
        planIsOfSaved: true,
        toolpathsKept: false,
        calculating: true,
        busy: true,
        failed: false,
      }),
    ).toBe('review')
  })
  it('waits while the plan job runs, even where the old plan was of the draft', () => {
    expect(
      afterConfirm({
        planIsOfSaved: true,
        toolpathsKept: true,
        calculating: false,
        busy: true,
        failed: false,
      }),
    ).toBe('wait')
  })
  it('waits while the new plan is not read yet', () => {
    expect(
      afterConfirm({
        planIsOfSaved: false,
        toolpathsKept: false,
        calculating: true,
        busy: true,
        failed: false,
      }),
    ).toBe('wait')
  })
  it('waits on a plan of the draft with no toolpaths and none being calculated, which is planned again', () => {
    expect(
      afterConfirm({
        planIsOfSaved: true,
        toolpathsKept: false,
        calculating: false,
        busy: false,
        failed: false,
      }),
    ).toBe('wait')
  })
  it('stops waiting when the plan job failed, and stays on Plan', () => {
    expect(
      afterConfirm({
        planIsOfSaved: true,
        toolpathsKept: false,
        calculating: true,
        busy: true,
        failed: true,
      }),
    ).toBe('stop')
  })
})

describe('loadBlocked', () => {
  it('refuses a plan of an older draft, asking to confirm again', () => {
    expect(
      loadBlocked({ planIsOfSaved: false, toolpathsKept: true, busy: false, contextRead: true }),
    ).toBe('Plan changed since this was planned: Confirm plan again to review it.')
  })
  it('refuses while a job runs', () => {
    expect(
      loadBlocked({ planIsOfSaved: true, toolpathsKept: true, busy: true, contextRead: true }),
    ).toBe('Wait for the job running to finish.')
  })
  it('waits for the toolpaths Review opened before', () => {
    expect(
      loadBlocked({ planIsOfSaved: true, toolpathsKept: false, busy: true, contextRead: true }),
    ).toBe('Load in Fusion waits for the toolpaths being calculated.')
  })
  it('refuses a plan whose toolpaths failed, without calculating them after on its own', () => {
    expect(
      loadBlocked({ planIsOfSaved: true, toolpathsKept: false, busy: false, contextRead: true }),
    ).toBe('This plan has no toolpaths: Edit plan, then Confirm plan again.')
  })
  it('waits for Fusion’s setups to be read', () => {
    expect(
      loadBlocked({ planIsOfSaved: true, toolpathsKept: true, busy: false, contextRead: false }),
    ).toBe('Reading your Fusion setups…')
  })
  it('allows a current plan', () => {
    expect(
      loadBlocked({ planIsOfSaved: true, toolpathsKept: true, busy: false, contextRead: true }),
    ).toBeNull()
  })
})
