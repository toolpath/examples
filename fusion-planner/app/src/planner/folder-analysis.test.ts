import { describe, expect, it } from 'vitest'

import { folderAnalysisOf } from './folder-analysis'

/*
  What a folder's card says of its own direction's analysis: a frame's or a 3 axis setup's in its
  tools' place while it is analyzed or once it failed; a 3+2 setup's never there, its tools
  staying, but its Analyze row back after a failure, as quoting's `analysisOf` keeps it, so there
  is always a way to ask again.
*/

describe('folderAnalysisOf', () => {
  it('puts a frame’s or a 3 axis setup’s analysis in its tools’ place', () => {
    expect(folderAnalysisOf(false, 'analyzing')).toEqual({ box: 'analyzing', row: null })
    expect(folderAnalysisOf(false, 'failed')).toEqual({ box: 'failed', row: null })
    expect(folderAnalysisOf(false, 'unanalyzed')).toEqual({ box: null, row: 'analyze' })
    expect(folderAnalysisOf(false, 'analyzed')).toEqual({ box: null, row: null })
  })

  it('keeps a 3+2 setup’s tools, its failed ask asked again from its Analyze row', () => {
    expect(folderAnalysisOf(true, 'analyzing')).toEqual({ box: null, row: null })
    expect(folderAnalysisOf(true, 'unanalyzed')).toEqual({ box: null, row: 'analyze' })
    expect(folderAnalysisOf(true, 'failed')).toEqual({ box: null, row: 'retry' })
    expect(folderAnalysisOf(true, 'analyzed')).toEqual({ box: null, row: null })
  })
})
