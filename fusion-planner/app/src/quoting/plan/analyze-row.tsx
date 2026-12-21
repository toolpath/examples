import type { DirectionAnalysis } from '@toolpath/plan'
import { Button, Tooltip } from '@toolpath/ui'
import type { FC } from 'react'

export interface AnalyzeRowProps {
  analysis?: DirectionAnalysis | undefined
  onAnalyze?: (() => void) | undefined
}

/** A direction not analyzed yet, with Analyze: nothing can be pinned from it until it is. */
export const AnalyzeRow: FC<AnalyzeRowProps> = ({ analysis, onAnalyze }) =>
  analysis === 'unanalyzed' ? (
    <div className="mt-2 flex items-center justify-between gap-2 text-sm">
      <span className="text-gray dark:text-zinc-300">Not analyzed yet</span>
      {onAnalyze ? (
        <Tooltip tip="Have Toolpath read this direction's features.">
          <Button variant="secondary" size="sm" onClick={onAnalyze}>
            Analyze direction
          </Button>
        </Tooltip>
      ) : null}
    </div>
  ) : null
