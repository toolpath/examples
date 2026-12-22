import type { DirectionStanding } from '../quoting/plan/region-session'

/**
 * What a folder's card says of its own direction's analysis (`folderAnalysisOf`): in its tools'
 * place (`box`), Analyzing, or failed with Retry and Delete; and its Analyze row (`row`), asking
 * for the first time or again.
 */
export interface FolderAnalysis {
  box: 'analyzing' | 'failed' | null
  row: 'analyze' | 'retry' | null
}

/**
 * What a folder's card says of its own direction's analysis, as quoting's card does: a frame's or
 * a 3 axis setup's in its tools' place while it is analyzed or once it failed. A 3+2 setup's own
 * card (`tilted`) keeps its tools, which reach other directions already in; once its ask failed,
 * its Analyze row is back, as quoting's `analysisOf` keeps it, and asks again.
 */
export const folderAnalysisOf = (tilted: boolean, standing: DirectionStanding): FolderAnalysis =>
  tilted
    ? {
        box: null,
        row: standing === 'unanalyzed' ? 'analyze' : standing === 'failed' ? 'retry' : null,
      }
    : {
        box: standing === 'analyzing' || standing === 'failed' ? standing : null,
        row: standing === 'unanalyzed' ? 'analyze' : null,
      }
