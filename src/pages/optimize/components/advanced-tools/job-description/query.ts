import { queryOptions } from '@tanstack/react-query'
import type { JobContext } from '@/modules/tracker/contracts/job-reference'

export function jobDescriptionQuery(job: JobContext | null) {
  return queryOptions({
    queryKey: ['job-description', job?.userId, job?.id, job?.resumeId],
    enabled: !!job,
    retryOnMount: false,
    queryFn: async () => {
      const { readJobContextDescription } =
        await import('@/modules/tracker/flows/job-context')

      return readJobContextDescription(job!)
    },
  })
}
