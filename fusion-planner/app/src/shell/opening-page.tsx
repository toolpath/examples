import type { JobEvent } from '../backend/types'
import { usePaletteWidth } from '../backend/palette-width'
import { JobCard, standInJob } from '../planner/job-card'
import { StepHeader } from '../planner/step-header'

/*
  Next pressed: Plan opens at once, under the way-to-Plan card, while the body is exported, uploaded and
  analyzed. The Plan page takes over, under the same card, once the analysis is read; a failed
  analysis goes back to Settings, which says why.
*/

/** The card's job: the export or analysis running, else (not started yet, or done and its report being read) a stand-in. */
export const openingJob = (job: JobEvent | null): JobEvent => {
  if (job && (job.kind === 'export' || job.kind === 'prepare') && job.state === 'running') {
    return job
  }
  const done = job?.kind === 'prepare' && job.state === 'done'
  return standInJob(done ? 'prepare' : 'export', job?.key ?? 'opening', {
    job: job?.job ?? 'opening',
    message: done ? 'Reading the analysis' : null,
  })
}

export interface OpeningPageProps {
  job: JobEvent | null
}

export const OpeningPage = ({ job }: OpeningPageProps) => {
  usePaletteWidth('wide')
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepHeader
        step="directions"
        onStep={() => {}}
        blocked={(step) => (step === 'directions' ? null : 'Toolpath is analyzing the part')}
      />
      <div className="min-h-0 flex-1">
        <JobCard job={openingJob(job)}>
          <div className="h-full bg-gray-50 dark:bg-zinc-975" />
        </JobCard>
      </div>
    </div>
  )
}
