import { useTrackerPages } from './use-tracker-jobs'
import { useCallback, useMemo, useState } from 'react'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'

export function useJobWindow(
  jobs: JobApplication[],
  status?: ApplicationStatus,
) {
  const key = status ?? 'list'
  const size = status ? 12 : 32
  const [limit, setLimit] = useState(size)

  const { lanes } = useTrackerPages()
  const lane = lanes[key]
  const more = lane.hasNextPage
  const loading = lane.isFetchingNextPage

  const error = lane.isFetchNextPageError
    ? getTrackerErrorMessage(lane.error)
    : undefined

  const rows = useMemo(
    () => (jobs.length > limit ? jobs.slice(0, limit) : jobs),
    [jobs, limit],
  )

  const local = limit < jobs.length

  const advance = useCallback(async () => {
    if (local) setLimit(limit + size)
    else if (more && !loading) {
      const next = await lane.fetchNextPage({ cancelRefetch: false })

      if (!next.isError) setLimit(limit + size)
    }
  }, [lane, limit, loading, local, more, size])

  return { rows, more: local || more, error, loading, advance }
}
