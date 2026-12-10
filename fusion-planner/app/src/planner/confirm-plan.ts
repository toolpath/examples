/*
  The steps between Plan and Fusion, as quoting's Plan Part → Review Plan → Estimate go:
  Confirm plan (Plan) applies the draft and has Toolpath plan it and calculate its toolpaths, in
  one request as quoting plans. Review opens at once, under one card, locked
  until Toolpath has made the plan, a few seconds in; its toolpaths are drawn as they come (the plan
  is then final, the toolpaths take the rest of the job). Load in Fusion (Review) brings those toolpaths into the
  document, once they are in. Only a plan of the draft as it stands is loaded.
*/

/** Where a Confirm plan waiting for its plan is now: Review usable, still waiting, or back to Plan. */
export const afterConfirm = ({
  planIsOfSaved,
  toolpathsKept,
  calculating,
  busy,
  failed,
}: {
  /** Toolpath's last plan, read, is of the draft as it stands. */
  planIsOfSaved: boolean
  /** Its toolpaths are calculated and kept. */
  toolpathsKept: boolean
  /** The plan job running has made its plan, the last one, and is calculating its toolpaths. */
  calculating: boolean
  /** A plan or Load job is running. */
  busy: boolean
  /** The plan or toolpaths job failed. */
  failed: boolean
}): 'review' | 'wait' | 'stop' =>
  failed ? 'stop' : planIsOfSaved && (calculating || (toolpathsKept && !busy)) ? 'review' : 'wait'

/** Why Load in Fusion can't be pressed now; null where it can. */
export const loadBlocked = ({
  planIsOfSaved,
  toolpathsKept,
  busy,
  contextRead,
}: {
  planIsOfSaved: boolean
  /** Its toolpaths are calculated and kept: until then only its plan is there to load from. */
  toolpathsKept: boolean
  busy: boolean
  /** Fusion's setups are read (or failed to read): where the CAM goes depends on them. */
  contextRead: boolean
}): string | null =>
  !planIsOfSaved
    ? 'Plan changed since this was planned: Confirm plan again to review it.'
    : busy && !toolpathsKept
      ? 'Load in Fusion waits for the toolpaths being calculated.'
      : busy
        ? 'Wait for the job running to finish.'
        : !toolpathsKept
          ? 'This plan has no toolpaths: Edit plan, then Confirm plan again.'
          : !contextRead
            ? 'Reading your Fusion setups…'
            : null
